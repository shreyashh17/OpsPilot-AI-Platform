from fastapi.testclient import TestClient

from app.main import app
from app.services.ml_risk_service import ml_risk_service
from app.schemas import RiskPredictionRequest
from app.store import store


def _login(client: TestClient, email: str) -> str:
    resp = client.post("/api/auth/login", json={"email": email, "password": "OpsPilot@2026"})
    assert resp.status_code == 200
    return resp.json()["access_token"]


def test_rbac_and_ownership_enforcement(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "store_path", tmp_path / "sheets_store.json")
    store.reset_to_seed()

    with TestClient(app) as client:
        emp_a_token = _login(client, "employee.a@alloinnoware.com")
        mgr_token = _login(client, "manager@alloinnoware.com")
        ldr_token = _login(client, "leadership@alloinnoware.com")

        # Employee A only sees Employee A's cycles
        portal = client.get("/api/ops/employee-portal", headers={"Authorization": f"Bearer {emp_a_token}"})
        assert portal.status_code == 200
        cycles = portal.json()["all_cycles"]
        assert len(cycles) >= 1
        assert all(c["Assigned Employee"] == "Employee A" for c in cycles)

        # Employee A cannot submit Employee B's cycle T002-C001
        forbidden_submit = client.post(
            "/api/ops/completions/submit",
            headers={"Authorization": f"Bearer {emp_a_token}"},
            json={"cycle_id": "T002-C001", "ticket_id": "TKT-2026-9999"},
        )
        assert forbidden_submit.status_code == 403

        # Employee A cannot access Manager Dashboard or Leadership Escalations or Settings
        assert client.get("/api/ops/manager/dashboard", headers={"Authorization": f"Bearer {emp_a_token}"}).status_code == 403
        assert client.get("/api/ops/leadership/escalations", headers={"Authorization": f"Bearer {emp_a_token}"}).status_code == 403
        assert client.patch("/api/ops/settings", headers={"Authorization": f"Bearer {emp_a_token}"}, json={"updates": {"DEMO_MODE": False}}).status_code == 403

        # Manager cannot patch global settings (Leadership only)
        assert client.patch("/api/ops/settings", headers={"Authorization": f"Bearer {mgr_token}"}, json={"updates": {"DEMO_MODE": False}}).status_code == 403
        # Leadership CAN patch global settings
        assert client.patch("/api/ops/settings", headers={"Authorization": f"Bearer {ldr_token}"}, json={"updates": {"DEMO_MODE": True}}).status_code == 200


def test_ml_models_and_rule_fallback():
    info = ml_risk_service.train_models()
    assert info["trained"] is True
    assert info["is_synthetic_demo_model"] is True
    assert "LogisticRegression" in info["metrics"]
    assert "RandomForestClassifier" in info["metrics"]

    req = RiskPredictionRequest(
        employee_id="EMP-B",
        task_frequency_days=7,
        historical_delay_count=3,
        avg_completion_duration_hours=9.5,
        previous_overdue_tasks=2,
        day_of_week=4,
        remaining_hours_before_deadline=-1.5,
        unresolved_cycle_count=2,
    )
    rf_pred = ml_risk_service.predict(req, model_choice="random_forest")
    lr_pred = ml_risk_service.predict(req, model_choice="logistic_regression")
    rb_pred = ml_risk_service.predict(req, model_choice="rule_based")

    assert rf_pred.risk_level in ("Low", "Medium", "High")
    assert lr_pred.risk_level in ("Low", "Medium", "High")
    assert rb_pred.risk_level == "High"
    assert rf_pred.is_synthetic_demo_model is True


def test_manager_to_employee_missed_deadline_and_nudge_emails(tmp_path, monkeypatch):
    from datetime import timedelta

    monkeypatch.setattr(store, "store_path", tmp_path / "sheets_store.json")
    st = store.reset_to_seed()
    now = store.get_now(st)
    for c in st["Task_Cycles"]:
        if c["Cycle ID"] == "T001-C001":
            c["Due Date"] = (now - timedelta(minutes=2)).isoformat(timespec="seconds")
    store.save(st)

    with TestClient(app) as client:
        mgr_token = _login(client, "manager@alloinnoware.com")
        emp_a_token = _login(client, "employee.a@alloinnoware.com")

        # 1. Automated SLA run sends EMPLOYEE_OVERDUE_NOTICE from Manager to Employee A
        run_resp = client.post("/api/ops/automation/run", headers={"Authorization": f"Bearer {mgr_token}"})
        assert run_resp.status_code == 200

        # 2. Manager sends manual warning email via Manager Portal
        nudge_resp = client.post(
            "/api/ops/manager/nudge-employee",
            headers={"Authorization": f"Bearer {mgr_token}"},
            json={
                "cycle_id": "T001-C001",
                "urgency": "Overdue Warning",
                "custom_message": "Please upload your WhatsApp daily update screenshot immediately.",
            },
        )
        assert nudge_resp.status_code == 200
        assert "employee.a@alloinnoware.com" in nudge_resp.json()["email"]["to"]

        # 3. Employee A sees both Manager emails in their Employee Portal inbox
        portal = client.get("/api/ops/employee-portal", headers={"Authorization": f"Bearer {emp_a_token}"})
        assert portal.status_code == 200
        inbox = portal.json()["employee_inbox"]
        alert_types = {m["alert_type"] for m in inbox}
        assert "EMPLOYEE_OVERDUE_NOTICE" in alert_types
        assert "MANAGER_NUDGE_TO_EMPLOYEE" in alert_types
        assert all(m["from_email"] == "manager@alloinnoware.com" for m in inbox)
