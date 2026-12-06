import base64
import io
from datetime import timedelta
import pytest
from PIL import Image, PngImagePlugin

from app.auth import USER_DIRECTORY
from app.ops_engine import (
    calculate_next_due_date,
    record_manager_acknowledgement,
    run_monitoring_cycle,
    submit_task_completion,
)
from app.schemas import CompletionSubmitRequest, ManagerAckRequest, UserOut
from app.store import IST, parse_iso, store


def _user(email: str) -> UserOut:
    rec = USER_DIRECTORY[email]
    return UserOut(
        user_id=rec["user_id"],
        name=rec["name"],
        email=rec["email"],
        role=rec["role"],
        department=rec["department"],
    )


def _sample_whatsapp_b64() -> str:
    img = Image.new("RGB", (300, 100), color=(15, 23, 42))
    meta = PngImagePlugin.PngInfo()
    meta.add_text(
        "ocr_text",
        "WhatsApp Operations Group: Daily Operations Update posted. 14 dispatches completed, 0 blockers.",
    )
    buf = io.BytesIO()
    img.save(buf, format="PNG", pnginfo=meta)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("utf-8")


@pytest.fixture(autouse=True)
def clean_seed(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "store_path", tmp_path / "sheets_store.json")
    st = store.reset_to_seed()
    st["Settings"]["DEMO_MODE"] = True
    store.save(st)
    yield


@pytest.mark.asyncio
async def test_all_eight_required_demonstration_scenarios():
    emp_a = _user("employee.a@alloinnoware.com")
    emp_b = _user("employee.b@alloinnoware.com")
    mgr = _user("manager@alloinnoware.com")

    # Scenario 1: Complete 7-day task (T002-C001) -> next cycle T002-C002 generated automatically
    res1 = await submit_task_completion(
        CompletionSubmitRequest(
            cycle_id="T002-C001",
            ticket_id="TKT-2026-1042",
            comments="Completed weekly portal vendor reconciliation.",
        ),
        emp_b,
    )
    assert res1["closed_cycle"]["Status"] == "Completed"
    next_cycles = [c["Cycle ID"] for c in res1["next_cycles_generated"]]
    assert "T002-C002" in next_cycles

    # Scenario 2: Duplicate Ticket ID submission from employee dashboard blocked; recorded only once
    with pytest.raises(Exception) as exc_info:
        await submit_task_completion(
            CompletionSubmitRequest(cycle_id="T002-C001", ticket_id="TKT-2026-1042"),
            emp_b,
        )
    assert "409" in str(exc_info.value) or "already" in str(exc_info.value).lower()
    comp_entries = [c for c in store.load()["Completion_Log"] if c["Cycle ID"] == "T002-C001"]
    assert len(comp_entries) == 1

    # Scenario 3: Submit WhatsApp proof for Daily Operations Update (T001-C001)
    res3 = await submit_task_completion(
        CompletionSubmitRequest(
            cycle_id="T001-C001",
            daily_update="Shared Daily Operations Update in WhatsApp Operations group; all tasks on schedule.",
            proof_reference="WA-OPS-2026-12-06",
            screenshot_base64=_sample_whatsapp_b64(),
            screenshot_filename="wa_daily.png",
        ),
        emp_a,
    )
    assert res3["closed_cycle"]["Status"] == "Completed"
    assert res3["validation"]["validation_status"] in ("Valid", "Needs Human Review")
    assert "Daily Operations Update" in res3["validation"]["extracted_text"]

    # Scenario 4: Miss deadline -> manager alert email generated
    with store.acquire_lock():
        st = store.load()
        now = store.get_now(st)
        for c in st["Task_Cycles"]:
            if c["Cycle ID"] in ("T003-C001", "T004-C001"):
                c["Due Date"] = (now - timedelta(minutes=2)).isoformat(timespec="seconds")
        store.save(st)

    run_monitoring_cycle()
    st = store.load()
    t3_alert = next((a for a in st["Alert_Log"] if a["Alert Key"] == "T003-C001_MANAGER_FIRST_ALERT"), None)
    t4_alert = next((a for a in st["Alert_Log"] if a["Alert Key"] == "T004-C001_MANAGER_FIRST_ALERT"), None)
    assert t3_alert is not None
    assert t4_alert is not None
    assert any(e["alert_key"] == "T003-C001_MANAGER_FIRST_ALERT" for e in st["Email_Outbox"])

    # Scenario 5: Manager acknowledges T003-C001 alert -> recorded, task cycle remains open
    ack = record_manager_acknowledgement(
        ManagerAckRequest(
            alert_id=t3_alert["Alert ID"],
            comment="Spoke with Employee C; audit pending portal submission.",
            corrective_action="Follow-up scheduled in 15 mins.",
            action_status="Under Review",
        ),
        mgr,
    )
    assert ack["Acknowledgement Status"] == "Acknowledged"
    t3_cycle = next(c for c in store.load()["Task_Cycles"] if c["Cycle ID"] == "T003-C001")
    assert t3_cycle["Status"] != "Completed"

    # Scenario 6 & 7: Advance clock past ack SLA (2m demo) & leadership escalation SLA (4m demo)
    with store.acquire_lock():
        st = store.load()
        st["meta"]["virtual_clock_offset_minutes"] = 5
        store.save(st)
    run_monitoring_cycle()

    alert_keys = {a["Alert Key"] for a in store.load()["Alert_Log"]}
    # Scenario 6: Unresolved tasks escalated to leadership
    assert "T003-C001_LEADERSHIP_ESCALATION" in alert_keys
    assert "T004-C001_LEADERSHIP_ESCALATION" in alert_keys
    # Scenario 7: Unacknowledged T004 triggers MANAGER_ACK_OVERDUE_ESCALATION; acknowledged T003 does not
    assert "T004-C001_MANAGER_ACK_OVERDUE_ESCALATION" in alert_keys
    assert "T003-C001_MANAGER_ACK_OVERDUE_ESCALATION" not in alert_keys

    # Scenario 8: Run automation repeatedly -> zero duplicates
    snap = store.load()
    counts_before = (
        len(snap["Task_Cycles"]),
        len(snap["Completion_Log"]),
        len(snap["Alert_Log"]),
        len(snap["Email_Outbox"]),
    )
    for _ in range(4):
        run_monitoring_cycle()
    snap_after = store.load()
    counts_after = (
        len(snap_after["Task_Cycles"]),
        len(snap_after["Completion_Log"]),
        len(snap_after["Alert_Log"]),
        len(snap_after["Email_Outbox"]),
    )
    assert counts_before == counts_after


def test_working_days_and_holiday_skip():
    st = store.load()
    task_daily = next(t for t in st["Task_Master"] if t["Task ID"] == "T001")
    cfg = st["Settings"]
    # Friday 2026-12-04 -> next working day with Mon-Fri should be Monday 2026-12-07
    friday = parse_iso("2026-12-04T18:00:00+05:30")
    next_due = calculate_next_due_date(task_daily, friday, cfg)
    assert next_due.strftime("%Y-%m-%d") == "2026-12-07"
