from __future__ import annotations

import base64
import io
from datetime import timedelta
from typing import Any

from fastapi import APIRouter, Depends
from PIL import Image, PngImagePlugin

from app.auth import USER_DIRECTORY, get_current_user, require_roles
from app.ops_engine import (
    record_manager_acknowledgement,
    refresh_derived_views,
    run_monitoring_cycle,
    submit_task_completion,
)
from app.schemas import CompletionSubmitRequest, DemoAdvanceRequest, ManagerAckRequest, UserOut
from app.store import IST, parse_iso, store


router = APIRouter(prefix="/api/demo", tags=["Demo & Verification"])


def _make_sample_whatsapp_png_b64() -> str:
    img = Image.new("RGB", (320, 120), color=(15, 23, 42))
    meta = PngImagePlugin.PngInfo()
    meta.add_text("ocr_text", "WhatsApp Ops Group: Daily Operations Update completed - All dispatches verified on schedule.")
    buf = io.BytesIO()
    img.save(buf, format="PNG", pnginfo=meta)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("utf-8")


@router.get("/state")
async def get_demo_state(user: UserOut = Depends(get_current_user)) -> dict[str, Any]:
    state = store.load()
    now = store.get_now(state)
    return {
        "demo_mode": bool(state["Settings"].get("DEMO_MODE", True)),
        "virtual_clock_offset_minutes": state["meta"].get("virtual_clock_offset_minutes", 0),
        "current_operational_time": now.isoformat(timespec="seconds"),
        "last_automation_run": state["meta"].get("last_automation_run"),
        "total_cycles": len(state["Task_Cycles"]),
        "total_completions": len(state["Completion_Log"]),
        "total_alerts": len(state["Alert_Log"]),
        "total_emails": len(state["Email_Outbox"]),
    }


@router.post("/toggle")
async def toggle_demo_mode(
    enabled: bool,
    user: UserOut = Depends(require_roles(["manager", "leadership"])),
) -> dict[str, Any]:
    with store.acquire_lock():
        state = store.load()
        now = store.get_now(state)
        state["Settings"]["DEMO_MODE"] = enabled
        state["Audit_Log"].append(
            {
                "timestamp": now.isoformat(timespec="seconds"),
                "actor": user.email,
                "action": "DEMO_MODE_TOGGLED",
                "details": f"DEMO_MODE set to {enabled}",
            }
        )
        store.save(state)
    return {"demo_mode": enabled}


@router.post("/advance-clock")
async def advance_virtual_clock(
    payload: DemoAdvanceRequest,
    user: UserOut = Depends(require_roles(["manager", "leadership"])),
) -> dict[str, Any]:
    """Advance the demo operational clock and execute monitoring automation."""
    with store.acquire_lock():
        state = store.load()
        cur_offset = int(state["meta"].get("virtual_clock_offset_minutes", 0))
        state["meta"]["virtual_clock_offset_minutes"] = cur_offset + payload.minutes
        now = store.get_now(state)
        refresh_derived_views(state, now)
        store.save(state)
    run_res = run_monitoring_cycle()
    return {
        "advanced_by_minutes": payload.minutes,
        "new_operational_time": run_res["executed_at"],
        "automation_result": run_res,
    }


@router.post("/reset")
async def reset_demo_database(
    user: UserOut = Depends(require_roles(["manager", "leadership"])),
) -> dict[str, Any]:
    state = store.reset_to_seed()
    now = store.get_now(state)
    refresh_derived_views(state, now)
    store.save(state)
    return {"message": "Operational database reset to initial 4-task seed.", "seeded_at": now.isoformat(timespec="seconds")}


@router.post("/run-all-scenarios")
async def run_all_eight_scenarios(
    user: UserOut = Depends(require_roles(["manager", "leadership"])),
) -> dict[str, Any]:
    """
    Execute all 8 required demonstration scenarios end-to-end on a clean seeded store
    and return verifiable assertions for each scenario.
    """
    state = store.reset_to_seed()
    state["Settings"]["DEMO_MODE"] = True
    store.save(state)

    emp_b = UserOut(**{k: v for k, v in USER_DIRECTORY["employee.b@alloinnoware.com"].items() if k != "password_hash"})
    emp_a = UserOut(**{k: v for k, v in USER_DIRECTORY["employee.a@alloinnoware.com"].items() if k != "password_hash"})
    mgr = UserOut(**{k: v for k, v in USER_DIRECTORY["manager@alloinnoware.com"].items() if k != "password_hash"})

    results: list[dict[str, Any]] = []

    # Scenario 1 & 2: Complete 7-day task (T002-C001) with Ticket ID; verify next cycle & duplicate protection
    res_t2 = await submit_task_completion(
        CompletionSubmitRequest(
            cycle_id="T002-C001",
            ticket_id="TKT-2026-1042",
            comments="Weekly vendor reconciliation completed on portal.",
        ),
        emp_b,
    )
    next_ids = [c["Cycle ID"] for c in res_t2["next_cycles_generated"]]
    results.append(
        {
            "scenario": 1,
            "name": "Complete 7-day task & auto-generate next cycle",
            "passed": "T002-C002" in next_ids,
            "details": f"Closed T002-C001, generated {next_ids}",
        }
    )

    dup_blocked = False
    try:
        await submit_task_completion(
            CompletionSubmitRequest(cycle_id="T002-C001", ticket_id="TKT-2026-1042"),
            emp_b,
        )
    except Exception:
        dup_blocked = True
    comp_count_t2 = sum(1 for c in store.load()["Completion_Log"] if c["Cycle ID"] == "T002-C001")
    results.append(
        {
            "scenario": 2,
            "name": "Submit Ticket ID & block duplicate completion",
            "passed": dup_blocked and comp_count_t2 == 1,
            "details": f"Duplicate blocked={dup_blocked}, Completion_Log entries for T002-C001={comp_count_t2}",
        }
    )

    # Scenario 3: Submit WhatsApp proof for Daily Operations Update (T001-C001)
    res_t1 = await submit_task_completion(
        CompletionSubmitRequest(
            cycle_id="T001-C001",
            daily_update="Daily operations update posted in WhatsApp Operations group; all dispatches verified.",
            proof_reference="WA-GROUP-OPS-20261206",
            screenshot_base64=_make_sample_whatsapp_png_b64(),
            screenshot_filename="whatsapp_daily_ops.png",
        ),
        emp_a,
    )
    results.append(
        {
            "scenario": 3,
            "name": "Submit WhatsApp proof for daily task",
            "passed": res_t1["closed_cycle"]["Status"] == "Completed" and bool(res_t1["completion_record"]["Proof URL"]),
            "details": f"Validation={res_t1['validation']['validation_status']}, Proof URL={res_t1['completion_record']['Proof URL']}",
        }
    )

    # Scenario 4: Miss deadline for T003-C001 -> Manager Alert generated
    with store.acquire_lock():
        st = store.load()
        now = store.get_now(st)
        for c in st["Task_Cycles"]:
            if c["Cycle ID"] == "T003-C001":
                c["Due Date"] = (now - timedelta(minutes=2)).isoformat(timespec="seconds")
            if c["Cycle ID"] == "T004-C001":
                c["Due Date"] = (now - timedelta(minutes=2)).isoformat(timespec="seconds")
        store.save(st)

    run_monitoring_cycle()
    st_after_4 = store.load()
    t3_mgr_alert = next((a for a in st_after_4["Alert_Log"] if a["Alert Key"] == "T003-C001_MANAGER_FIRST_ALERT"), None)
    results.append(
        {
            "scenario": 4,
            "name": "Miss deadline -> Manager alert email generated",
            "passed": t3_mgr_alert is not None,
            "details": f"Alert Key={t3_mgr_alert['Alert Key'] if t3_mgr_alert else 'None'}",
        }
    )

    # Scenario 5: Acknowledge T003-C001 manager alert -> recorded, task stays open
    ack_res = record_manager_acknowledgement(
        ManagerAckRequest(
            alert_id=t3_mgr_alert["Alert ID"],
            comment="Contacted Employee C to complete portal audit.",
            corrective_action="Employee C completing portal upload within 30 mins.",
            action_status="Under Review",
        ),
        mgr,
    )
    t3_cycle = next(c for c in store.load()["Task_Cycles"] if c["Cycle ID"] == "T003-C001")
    results.append(
        {
            "scenario": 5,
            "name": "Acknowledge manager alert without closing employee task",
            "passed": ack_res["Acknowledgement Status"] == "Acknowledged" and t3_cycle["Status"] != "Completed",
            "details": f"Ack Status={ack_res['Acknowledgement Status']}, Cycle Status={t3_cycle['Status']}",
        }
    )

    # Scenario 6 & 7: Advance clock past ack SLA & leadership escalation SLA
    # T003-C001 was acknowledged -> triggers LEADERSHIP_ESCALATION (unresolved past 4 min demo SLA)
    # T004-C001 was NOT acknowledged -> triggers both MANAGER_ACK_OVERDUE_ESCALATION and LEADERSHIP_ESCALATION
    with store.acquire_lock():
        st = store.load()
        st["meta"]["virtual_clock_offset_minutes"] = int(st["meta"]["virtual_clock_offset_minutes"]) + 5
        store.save(st)
    run_monitoring_cycle()

    st_after_67 = store.load()
    keys = {a["Alert Key"] for a in st_after_67["Alert_Log"]}
    results.append(
        {
            "scenario": 6,
            "name": "Unresolved task -> Leadership escalation",
            "passed": "T003-C001_LEADERSHIP_ESCALATION" in keys and "T004-C001_LEADERSHIP_ESCALATION" in keys,
            "details": "Both T003-C001 and T004-C001 escalated to Leadership.",
        }
    )
    results.append(
        {
            "scenario": 7,
            "name": "Manager fails to acknowledge within SLA -> Leadership notified",
            "passed": "T004-C001_MANAGER_ACK_OVERDUE_ESCALATION" in keys and "T003-C001_MANAGER_ACK_OVERDUE_ESCALATION" not in keys,
            "details": "T004-C001 triggered MANAGER_ACK_OVERDUE_ESCALATION; acknowledged T003-C001 did not.",
        }
    )

    # Scenario 8: Run automation repeatedly -> zero duplicates
    before_cycles = len(st_after_67["Task_Cycles"])
    before_comps = len(st_after_67["Completion_Log"])
    before_alerts = len(st_after_67["Alert_Log"])
    before_emails = len(st_after_67["Email_Outbox"])

    for _ in range(3):
        run_monitoring_cycle()

    st_after_8 = store.load()
    no_dups = (
        len(st_after_8["Task_Cycles"]) == before_cycles
        and len(st_after_8["Completion_Log"]) == before_comps
        and len(st_after_8["Alert_Log"]) == before_alerts
        and len(st_after_8["Email_Outbox"]) == before_emails
    )
    results.append(
        {
            "scenario": 8,
            "name": "Repeated automation runs produce zero duplicate cycles, completions, or alerts",
            "passed": no_dups,
            "details": f"Cycles={len(st_after_8['Task_Cycles'])}, Completions={len(st_after_8['Completion_Log'])}, Alerts={len(st_after_8['Alert_Log'])}, Emails={len(st_after_8['Email_Outbox'])}",
        }
    )

    return {
        "all_passed": all(r["passed"] for r in results),
        "scenarios": results,
    }
