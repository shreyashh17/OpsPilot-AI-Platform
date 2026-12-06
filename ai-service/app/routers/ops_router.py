from __future__ import annotations

from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse

from app.auth import get_current_user, require_roles, verify_ack_token
from app.config import settings
from app.ops_engine import (
    compute_analytics_payload,
    compute_cycle_risk_prediction,
    create_task_master,
    record_manager_acknowledgement,
    refresh_derived_views,
    run_monitoring_cycle,
    send_manual_manager_nudge,
    submit_task_completion,
    update_task_master,
)
from app.schemas import (
    CompletionSubmitRequest,
    ManagerAckRequest,
    ManagerNudgeRequest,
    SettingsUpdateRequest,
    TaskMasterCreate,
    TaskMasterUpdate,
    UserOut,
)
from app.store import parse_iso, store


router = APIRouter(prefix="/api/ops", tags=["Operations"])


@router.get("/employee-portal")
async def get_employee_portal(user: UserOut = Depends(get_current_user)) -> dict[str, Any]:
    """
    Single operating location for employees.
    Employees ONLY see their own assigned tasks/cycles (server-side RBAC).
    Managers and Leadership can inspect all cycles or filter by employee.
    """
    state = store.load()
    now = store.get_now(state)
    refresh_derived_views(state, now)

    task_map = {t["Task ID"]: t for t in state["Task_Master"]}
    all_cycles = state["Task_Cycles"]

    if user.role == "employee":
        visible_cycles = [
            c for c in all_cycles if c.get("Employee Email", "").lower() == user.email.lower()
        ]
        visible_completions = [
            cl
            for cl in state["Completion_Log"]
            if user.email.lower() in cl.get("Employee Identity", "").lower()
        ]
    else:
        visible_cycles = all_cycles
        visible_completions = state["Completion_Log"]

    today_str = now.strftime("%Y-%m-%d")
    enriched_cycles = []
    for c in visible_cycles:
        t = task_map.get(c["Task ID"], {})
        risk = compute_cycle_risk_prediction(c, state, now) if c["Status"] != "Completed" else None
        enriched_cycles.append(
            {
                **c,
                "Task Name": t.get("Task Name", c["Task ID"]),
                "Description": t.get("Description", ""),
                "Frequency": t.get("Frequency", ""),
                "Interval Days": t.get("Interval Days", 1),
                "Proof Type": t.get("Proof Type", "Ticket ID"),
                "Recurrence Mode": t.get("Recurrence Mode", "Completion_Based"),
                "Working Days Only": t.get("Working Days Only", False),
                "Due Time": t.get("Due Time", "18:00"),
                "is_due_today": c["Due Date"][:10] == today_str,
                "risk_prediction": risk,
            }
        )

    pending_cnt = sum(1 for c in visible_cycles if c["Status"] == "Pending")
    overdue_cnt = sum(1 for c in visible_cycles if c["Status"] == "Overdue")
    completed_cnt = sum(1 for c in visible_cycles if c["Status"] == "Completed")
    todays_tasks = [c for c in enriched_cycles if c["Status"] != "Completed" and c["is_due_today"]]
    upcoming_tasks = [c for c in enriched_cycles if c["Status"] != "Completed" and not c["is_due_today"]]

    if user.role == "employee":
        employee_inbox = [
            e
            for e in reversed(state.get("Email_Outbox", []))
            if any(user.email.lower() == r.lower() for r in e.get("to", []))
        ]
    else:
        employee_inbox = list(reversed(state.get("Email_Outbox", [])))

    return {
        "user": user.model_dump(),
        "current_time": now.isoformat(timespec="seconds"),
        "summary": {
            "assigned_tasks": len(visible_cycles),
            "pending_tasks": pending_cnt,
            "overdue_tasks": overdue_cnt,
            "completed_tasks": completed_cnt,
        },
        "todays_tasks": todays_tasks,
        "upcoming_tasks": upcoming_tasks,
        "all_cycles": enriched_cycles,
        "completion_history": list(reversed(visible_completions)),
        "employee_inbox": employee_inbox,
    }


@router.get("/cycles/{cycle_id}")
async def get_cycle_detail(cycle_id: str, user: UserOut = Depends(get_current_user)) -> dict[str, Any]:
    state = store.load()
    now = store.get_now(state)
    refresh_derived_views(state, now)

    cycle = next((c for c in state["Task_Cycles"] if c["Cycle ID"] == cycle_id), None)
    if not cycle:
        raise HTTPException(status_code=404, detail=f"Cycle '{cycle_id}' not found")

    if user.role == "employee" and cycle.get("Employee Email", "").lower() != user.email.lower():
        raise HTTPException(status_code=403, detail="Access denied: you do not own this task cycle")

    task = next((t for t in state["Task_Master"] if t["Task ID"] == cycle["Task ID"]), {})
    completions = [cl for cl in state["Completion_Log"] if cl["Cycle ID"] == cycle_id]
    alerts = [a for a in state["Alert_Log"] if a["Cycle ID"] == cycle_id]
    risk = compute_cycle_risk_prediction(cycle, state, now) if cycle["Status"] != "Completed" else None

    return {
        "cycle": cycle,
        "task": task,
        "completions": completions,
        "alerts": alerts,
        "risk_prediction": risk,
        "current_time": now.isoformat(timespec="seconds"),
    }


@router.post("/completions/submit")
async def submit_completion(
    payload: CompletionSubmitRequest,
    user: UserOut = Depends(get_current_user),
) -> dict[str, Any]:
    return await submit_task_completion(payload, user)


@router.get("/proofs/{filename}")
async def get_proof_file(filename: str):
    """Serve locally stored mock Drive proof screenshots safely."""
    safe_name = Path(filename).name
    target = settings.drive_mock_dir / safe_name
    if not target.exists():
        raise HTTPException(status_code=404, detail="Proof file not found")
    return FileResponse(target)


@router.get("/manager/dashboard")
async def get_manager_dashboard(
    user: UserOut = Depends(require_roles(["manager", "leadership"])),
) -> dict[str, Any]:
    state = store.load()
    now = store.get_now(state)
    refresh_derived_views(state, now)

    task_map = {t["Task ID"]: t for t in state["Task_Master"]}
    cycles_enriched = [
        {
            **c,
            "Task Name": task_map.get(c["Task ID"], {}).get("Task Name", c["Task ID"]),
            "Frequency": task_map.get(c["Task ID"], {}).get("Frequency", ""),
            "Proof Type": task_map.get(c["Task ID"], {}).get("Proof Type", ""),
            "risk_prediction": compute_cycle_risk_prediction(c, state, now) if c["Status"] != "Completed" else None,
        }
        for c in state["Task_Cycles"]
    ]

    alerts = state["Alert_Log"]
    manager_alerts = [a for a in alerts if a["Alert Type"] == "MANAGER_FIRST_ALERT"]
    analytics = compute_analytics_payload(state, now)

    return {
        "current_time": now.isoformat(timespec="seconds"),
        "kpis": analytics["kpis"],
        "employee_summary": state["Manager_Dashboard"],
        "tasks_and_cycles": cycles_enriched,
        "manager_alerts": list(reversed(manager_alerts)),
        "completion_log": list(reversed(state["Completion_Log"])),
        "email_outbox": list(reversed(state["Email_Outbox"])),
    }


@router.post("/manager/acknowledge")
async def acknowledge_alert(
    payload: ManagerAckRequest,
    ack_token: Optional[str] = Query(default=None),
    user: UserOut = Depends(require_roles(["manager", "leadership"])),
) -> dict[str, Any]:
    if ack_token:
        claims = verify_ack_token(ack_token)
        if claims.get("alert_id") != payload.alert_id:
            raise HTTPException(status_code=403, detail="Acknowledgement token does not match alert ID")
    updated_alert = record_manager_acknowledgement(payload, user)
    return {"message": "Alert acknowledged. Task cycle remains open until valid employee completion.", "alert": updated_alert}


@router.post("/manager/nudge-employee")
async def manager_nudge_employee(
    payload: ManagerNudgeRequest,
    user: UserOut = Depends(require_roles(["manager", "leadership"])),
) -> dict[str, Any]:
    res = send_manual_manager_nudge(payload, user)
    return {"message": "Email notification dispatched to employee.", **res}


@router.get("/leadership/escalations")
async def get_leadership_escalations(
    user: UserOut = Depends(require_roles(["leadership", "manager"])),
) -> dict[str, Any]:
    state = store.load()
    now = store.get_now(state)
    refresh_derived_views(state, now)

    cycles_map = {c["Cycle ID"]: c for c in state["Task_Cycles"]}
    task_map = {t["Task ID"]: t for t in state["Task_Master"]}
    alerts = state["Alert_Log"]

    escalations = [a for a in alerts if "ESCALATION" in str(a.get("Alert Type", "")) or a.get("Alert Type") == "CONSOLIDATED_REMINDER"]
    enriched_escalations = []
    for a in reversed(escalations):
        c = cycles_map.get(a["Cycle ID"], {})
        t = task_map.get(a.get("Task ID", ""), {})
        first_mgr = next(
            (m for m in alerts if m["Cycle ID"] == a["Cycle ID"] and m["Alert Type"] == "MANAGER_FIRST_ALERT"),
            None,
        )
        history = [h for h in alerts if h["Cycle ID"] == a["Cycle ID"]]
        enriched_escalations.append(
            {
                **a,
                "Cycle Status": c.get("Status", "Unknown"),
                "Overdue Hours": c.get("Overdue Hours", 0),
                "Submitted Proof": c.get("Ticket ID") or c.get("Completion Proof") or "None submitted",
                "Manager Ack Status": first_mgr.get("Acknowledgement Status", "N/A") if first_mgr else "N/A",
                "Manager Comments": first_mgr.get("Manager Comments", "") if first_mgr else "",
                "Corrective Action": first_mgr.get("Corrective Action", "") if first_mgr else "",
                "Task Frequency": t.get("Frequency", ""),
                "Alert History": history,
            }
        )

    unresolved_count = sum(1 for e in enriched_escalations if e.get("Resolution Status") != "Resolved")
    return {
        "current_time": now.isoformat(timespec="seconds"),
        "restricted_to_leadership": user.role == "leadership",
        "unresolved_escalations_count": unresolved_count,
        "escalations": enriched_escalations,
        "employee_performance": state["Manager_Dashboard"],
        "all_alerts": list(reversed(alerts)),
    }


@router.get("/analytics")
async def get_analytics(
    employee: Optional[str] = Query(default=None),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    user: UserOut = Depends(require_roles(["manager", "leadership"])),
) -> dict[str, Any]:
    state = store.load()
    now = store.get_now(state)
    refresh_derived_views(state, now)
    return compute_analytics_payload(
        state, now, employee_filter=employee, start_date=start_date, end_date=end_date
    )


@router.get("/task-master")
async def list_task_master(user: UserOut = Depends(require_roles(["manager", "leadership"]))) -> list[dict[str, Any]]:
    state = store.load()
    return state["Task_Master"]


@router.post("/task-master")
async def add_task_master(
    payload: TaskMasterCreate,
    user: UserOut = Depends(require_roles(["leadership", "manager"])),
) -> dict[str, Any]:
    return create_task_master(payload, user)


@router.patch("/task-master/{task_id}")
async def edit_task_master(
    task_id: str,
    payload: TaskMasterUpdate,
    user: UserOut = Depends(require_roles(["leadership", "manager"])),
) -> dict[str, Any]:
    return update_task_master(task_id, payload, user)


@router.get("/settings")
async def get_settings(user: UserOut = Depends(require_roles(["manager", "leadership"]))) -> dict[str, Any]:
    state = store.load()
    return {
        "settings": state["Settings"],
        "meta": state["meta"],
        "audit_log": list(reversed(state.get("Audit_Log", [])[-30:])),
    }


@router.patch("/settings")
async def update_settings(
    payload: SettingsUpdateRequest,
    user: UserOut = Depends(require_roles(["leadership"])),
) -> dict[str, Any]:
    """Only Leadership/Admin may modify global SLA and system settings."""
    with store.acquire_lock():
        state = store.load()
        now = store.get_now(state)
        for k, v in payload.updates.items():
            state["Settings"][k] = v
        state["Audit_Log"].append(
            {
                "timestamp": now.isoformat(timespec="seconds"),
                "actor": user.email,
                "action": "SETTINGS_UPDATED",
                "details": f"Updated settings keys: {list(payload.updates.keys())}",
            }
        )
        store.save(state)
        return state["Settings"]


@router.get("/sheets/snapshot")
async def get_seven_sheets_snapshot(
    user: UserOut = Depends(require_roles(["manager", "leadership"])),
) -> dict[str, Any]:
    """Return all 7 Google Sheets tables mirroring the spreadsheet database."""
    state = store.load()
    now = store.get_now(state)
    refresh_derived_views(state, now)
    return {
        "Task_Master": state["Task_Master"],
        "Task_Cycles": state["Task_Cycles"],
        "Employee_Portal": state["Employee_Portal"],
        "Completion_Log": state["Completion_Log"],
        "Manager_Dashboard": state["Manager_Dashboard"],
        "Alert_Log": state["Alert_Log"],
        "Settings": state["Settings"],
    }


@router.post("/automation/run")
async def trigger_automation_cycle(
    user: UserOut = Depends(require_roles(["manager", "leadership"])),
) -> dict[str, Any]:
    return run_monitoring_cycle()
