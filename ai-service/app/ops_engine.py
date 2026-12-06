from __future__ import annotations

import base64
import re
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from fastapi import HTTPException, status

from app.auth import create_ack_token
from app.config import settings
from app.schemas import (
    CompletionSubmitRequest,
    ManagerAckRequest,
    ManagerNudgeRequest,
    ProofValidationRequest,
    RiskPredictionRequest,
    TaskMasterCreate,
    TaskMasterUpdate,
    UserOut,
)
from app.services.email_service import send_real_email_if_configured
from app.services.ml_risk_service import ml_risk_service
from app.services.proof_validator import validate_proof
from app.store import IST, parse_iso, store


WEEKDAY_CODES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _iso(dt: datetime) -> str:
    return dt.astimezone(IST).isoformat(timespec="seconds")


def get_sla_minutes(cfg: dict[str, Any]) -> dict[str, int]:
    demo = bool(cfg.get("DEMO_MODE", False))
    if demo:
        return {
            "manager_alert_delay": int(cfg.get("DEMO_MANAGER_ALERT_DELAY_MINUTES", 1)),
            "manager_ack_sla": int(cfg.get("DEMO_MANAGER_ACK_SLA_MINUTES", 2)),
            "leadership_escalation_sla": int(cfg.get("DEMO_LEADERSHIP_ESCALATION_SLA_MINUTES", 4)),
            "reminder_frequency": int(cfg.get("DEMO_REMINDER_FREQUENCY_MINUTES", 5)),
        }
    return {
        "manager_alert_delay": int(cfg.get("MANAGER_ALERT_DELAY_MINUTES", 15)),
        "manager_ack_sla": int(cfg.get("MANAGER_ACK_SLA_MINUTES", 120)),
        "leadership_escalation_sla": int(cfg.get("LEADERSHIP_ESCALATION_SLA_MINUTES", 240)),
        "reminder_frequency": int(cfg.get("REMINDER_FREQUENCY_MINUTES", 1440)),
    }


def _is_working_day(dt: datetime, working_days: list[str], holidays: set[str]) -> bool:
    day_code = WEEKDAY_CODES[dt.weekday()]
    date_str = dt.strftime("%Y-%m-%d")
    return day_code in working_days and date_str not in holidays


def calculate_next_due_date(
    task: dict[str, Any],
    base_dt: datetime,
    cfg: dict[str, Any],
) -> datetime:
    """
    Calculate next due date respecting Interval Days, Due Time, Working Days Only,
    and configurable Holidays.
    """
    interval = max(1, int(task.get("Interval Days", 1)))
    due_time_str = str(task.get("Due Time", cfg.get("DEFAULT_DUE_TIME", "18:00")))
    try:
        hh, mm = [int(x) for x in due_time_str.split(":")[:2]]
    except Exception:
        hh, mm = 18, 0

    working_days_only = bool(task.get("Working Days Only", False))
    working_days = list(cfg.get("WORKING_DAYS", ["Mon", "Tue", "Wed", "Thu", "Fri"]))
    holidays = set(cfg.get("HOLIDAYS", []))

    if working_days_only:
        candidate = base_dt
        added = 0
        safety = 0
        while added < interval and safety < 400:
            candidate = candidate + timedelta(days=1)
            safety += 1
            if _is_working_day(candidate, working_days, holidays):
                added += 1
    else:
        candidate = base_dt + timedelta(days=interval)

    return candidate.replace(hour=hh, minute=mm, second=0, microsecond=0)


def refresh_derived_views(state: dict[str, Any], now: datetime) -> None:
    """Rebuild Employee_Portal and Manager_Dashboard sheets from Task_Master, Task_Cycles, and Alert_Log."""
    task_map = {t["Task ID"]: t for t in state.get("Task_Master", [])}
    cycles = state.get("Task_Cycles", [])
    alerts = state.get("Alert_Log", [])

    # Update Overdue Hours & Status on active cycles dynamically
    for c in cycles:
        if c["Status"] != "Completed":
            due_dt = parse_iso(c["Due Date"])
            if now > due_dt:
                c["Status"] = "Overdue"
                c["Overdue Hours"] = round((now - due_dt).total_seconds() / 3600.0, 2)
            else:
                c["Status"] = "Pending"
                c["Overdue Hours"] = 0.0

    # 1. Employee_Portal (active/latest cycles + required action metadata)
    portal_rows: list[dict[str, Any]] = []
    for c in cycles:
        t = task_map.get(c["Task ID"], {})
        portal_rows.append(
            {
                "Cycle ID": c["Cycle ID"],
                "Task ID": c["Task ID"],
                "Task Name": t.get("Task Name", c["Task ID"]),
                "Description": t.get("Description", ""),
                "Assigned Employee": c["Assigned Employee"],
                "Employee Email": c.get("Employee Email", t.get("Employee Email", "")),
                "Due Date": c["Due Date"],
                "Frequency": t.get("Frequency", ""),
                "Recurrence Mode": t.get("Recurrence Mode", "Completion_Based"),
                "Status": c["Status"],
                "Required Proof": t.get("Proof Type", "Ticket ID"),
                "Ticket ID Input": c.get("Ticket ID", ""),
                "Daily Update Input": "",
                "Screenshot Upload": c.get("Completion Proof", ""),
                "Submit Completion Action": "Completed" if c["Status"] == "Completed" else "Submit Completion",
                "Overdue Hours": c.get("Overdue Hours", 0.0),
                "Validation Status": c.get("Validation Status", "Pending Submission"),
            }
        )
    state["Employee_Portal"] = portal_rows

    # 2. Manager_Dashboard (employee-wise aggregations)
    emp_map: dict[str, str] = dict(state.get("Settings", {}).get("EMPLOYEE_EMAIL_MAP", {}))
    for t in state.get("Task_Master", []):
        emp_map.setdefault(t["Assigned Employee"], t["Employee Email"])

    manager_rows: list[dict[str, Any]] = []
    for emp_name, emp_email in emp_map.items():
        emp_cycles = [c for c in cycles if c["Assigned Employee"] == emp_name]
        emp_cycle_ids = {c["Cycle ID"] for c in emp_cycles}
        emp_alerts = [a for a in alerts if a["Cycle ID"] in emp_cycle_ids]

        pending_cnt = sum(1 for c in emp_cycles if c["Status"] == "Pending")
        overdue_cnt = sum(1 for c in emp_cycles if c["Status"] == "Overdue")
        completed_cnt = sum(1 for c in emp_cycles if c["Status"] == "Completed")
        total_cnt = len(emp_cycles)
        pct = round((completed_cnt / total_cnt) * 100.0, 1) if total_cnt > 0 else 0.0

        unacked = sum(
            1
            for a in emp_alerts
            if a.get("Alert Type") == "MANAGER_FIRST_ALERT"
            and a.get("Acknowledgement Status") == "Pending"
            and a.get("Resolution Status") != "Resolved"
        )
        esc_cnt = sum(
            1
            for a in emp_alerts
            if "ESCALATION" in str(a.get("Alert Type", ""))
        )

        ack_status = "No Active Alerts"
        if emp_alerts:
            ack_status = f"{unacked} Pending Ack" if unacked > 0 else "All Acknowledged"

        manager_rows.append(
            {
                "Employee": emp_name,
                "Employee Email": emp_email,
                "Pending Tasks": pending_cnt,
                "Completed Tasks": completed_cnt,
                "Overdue Tasks": overdue_cnt,
                "Completion Percentage": pct,
                "Acknowledgement Status": ack_status,
                "Escalation Counts": esc_cnt,
            }
        )
    state["Manager_Dashboard"] = manager_rows


def generate_task_cycles_locked(state: dict[str, Any], now: datetime) -> list[dict[str, Any]]:
    """
    Idempotent recurring task cycle generator.
    Creates Cycle 1 for active tasks with no existing cycles, or next cycle when
    the latest cycle is Completed and no open cycle exists.
    """
    created: list[dict[str, Any]] = []
    cycles = state["Task_Cycles"]
    cfg = state["Settings"]

    for task in state["Task_Master"]:
        if not task.get("Active Status", True):
            continue
        task_id = task["Task ID"]
        task_cycles = [c for c in cycles if c["Task ID"] == task_id]

        # Idempotency check: skip if an active (Pending or Overdue) cycle already exists
        has_open_cycle = any(c["Status"] in ("Pending", "Overdue") for c in task_cycles)
        if has_open_cycle:
            continue

        if not task_cycles:
            next_num = 1
            due_dt = calculate_next_due_date(task, now, cfg)
        else:
            latest = max(task_cycles, key=lambda x: int(x["Cycle Number"]))
            next_num = int(latest["Cycle Number"]) + 1
            if latest.get("Next Due Date"):
                due_dt = parse_iso(latest["Next Due Date"])
            else:
                mode = task.get("Recurrence Mode", "Completion_Based")
                if mode == "Fixed_Calendar":
                    base_dt = parse_iso(latest["Due Date"])
                else:
                    comp_ts = latest.get("Completion Timestamp")
                    base_dt = parse_iso(comp_ts) if comp_ts else now
                due_dt = calculate_next_due_date(task, base_dt, cfg)

        cycle_id = f"{task_id}-C{next_num:03d}"
        # Double-check unique Cycle ID
        if any(c["Cycle ID"] == cycle_id for c in cycles):
            continue

        new_cycle = {
            "Cycle ID": cycle_id,
            "Task ID": task_id,
            "Cycle Number": next_num,
            "Due Date": _iso(due_dt),
            "Assigned Employee": task["Assigned Employee"],
            "Employee Email": task["Employee Email"],
            "Status": "Pending",
            "Created Timestamp": _iso(now),
            "Completion Timestamp": "",
            "Ticket ID": "",
            "Completion Proof": "",
            "Overdue Hours": 0.0,
            "Next Due Date": "",
            "Validation Status": "Pending Submission",
        }
        cycles.append(new_cycle)
        created.append(new_cycle)

    if created:
        state["Audit_Log"].append(
            {
                "timestamp": _iso(now),
                "actor": "automation:generateTaskCycles",
                "action": "CYCLES_GENERATED",
                "details": f"Generated {len(created)} cycle(s): {[c['Cycle ID'] for c in created]}",
            }
        )
    return created


def _save_mock_drive_file(cycle_id: str, filename: str, b64_content: str) -> str:
    if "," in b64_content and b64_content.strip().startswith("data:"):
        b64_content = b64_content.split(",", 1)[1]
    raw = base64.b64decode(b64_content)
    # File upload validation: max 5 MB and safe extension
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Uploaded proof file exceeds 5 MB limit")
    safe_ext = Path(filename or "proof.png").suffix.lower()
    if safe_ext not in (".png", ".jpg", ".jpeg", ".webp", ".pdf"):
        safe_ext = ".png"
    target_name = f"{cycle_id}_{uuid.uuid4().hex[:8]}{safe_ext}"
    target_path = settings.drive_mock_dir / target_name
    target_path.write_bytes(raw)
    return f"/api/ops/proofs/{target_name}"


async def submit_task_completion(req: CompletionSubmitRequest, user: UserOut) -> dict[str, Any]:
    """
    Authorize employee ownership, validate proof via OCR + Gemini/deterministic rules,
    atomically record Completion_Log, close Cycle, resolve alerts, and generate next Cycle.
    """
    # 1. Pre-lock read to validate ownership & gather task metadata for async AI validation
    pre_state = store.load()
    cycle_preview = next((c for c in pre_state["Task_Cycles"] if c["Cycle ID"] == req.cycle_id), None)
    if not cycle_preview:
        raise HTTPException(status_code=404, detail=f"Cycle '{req.cycle_id}' not found")

    # Strict RBAC & ownership check (never trust frontend employee email!)
    if user.role == "employee" and cycle_preview.get("Employee Email", "").lower() != user.email.lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Employees can only submit completions for their own assigned tasks.",
        )
    if user.role not in ("employee",):
        # Enforce core rule: only authorized assigned employee may submit completion
        if cycle_preview.get("Employee Email", "").lower() != user.email.lower():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the assigned employee may submit task completion. Manager acknowledgement cannot mark a task complete.",
            )

    if cycle_preview["Status"] == "Completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cycle '{req.cycle_id}' is already completed. Duplicate submissions are blocked.",
        )

    task_preview = next((t for t in pre_state["Task_Master"] if t["Task ID"] == cycle_preview["Task ID"]), None)
    if not task_preview:
        raise HTTPException(status_code=404, detail="Parent task definition not found")

    cfg = pre_state["Settings"]
    ticket_regex = str(cfg.get("TICKET_ID_REGEX", r"^(TKT|INC|REQ|OPS)-\d{4}-\d{3,6}$"))

    # 2. Run proof validation (OCR + Gemini API if configured + deterministic rules)
    submission_text = " ".join(
        part for part in [req.daily_update or "", req.comments or ""] if part
    ).strip()

    val_result = await validate_proof(
        ProofValidationRequest(
            task_id=task_preview["Task ID"],
            task_name=task_preview["Task Name"],
            task_description=task_preview["Description"],
            required_proof_type=task_preview["Proof Type"],
            employee_submission=submission_text,
            ticket_id=req.ticket_id,
            proof_reference=req.proof_reference or req.proof_url,
            image_base64=req.screenshot_base64,
        ),
        ticket_regex=ticket_regex,
    )

    if val_result.validation_status == "Invalid":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": "Proof validation failed deterministic/AI checks.",
                "validation": val_result.model_dump(),
            },
        )

    # 3. Acquire lock for atomic completion + next cycle generation
    with store.acquire_lock():
        state = store.load()
        now = store.get_now(state)

        cycle = next((c for c in state["Task_Cycles"] if c["Cycle ID"] == req.cycle_id), None)
        if not cycle:
            raise HTTPException(status_code=404, detail="Cycle not found")

        # Idempotency & duplicate submission protection inside lock
        if cycle["Status"] == "Completed" or any(
            cl["Cycle ID"] == req.cycle_id for cl in state["Completion_Log"]
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Duplicate submission rejected: '{req.cycle_id}' already has an immutable completion record.",
            )

        task = next((t for t in state["Task_Master"] if t["Task ID"] == cycle["Task ID"]), None)
        if not task:
            raise HTTPException(status_code=404, detail="Task definition missing")

        # Persist uploaded screenshot to Drive mock directory if provided
        proof_url = req.proof_url or req.proof_reference or ""
        if req.screenshot_base64:
            proof_url = _save_mock_drive_file(
                req.cycle_id,
                req.screenshot_filename or "whatsapp_proof.png",
                req.screenshot_base64,
            )

        due_dt = parse_iso(cycle["Due Date"])
        overdue_hours = round(max(0.0, (now - due_dt).total_seconds() / 3600.0), 2)

        # Compute next cycle due date according to configured recurrence policy
        recurrence_mode = task.get("Recurrence Mode", "Completion_Based")
        base_for_next = now if recurrence_mode == "Completion_Based" else due_dt
        next_due_dt = calculate_next_due_date(task, base_for_next, state["Settings"])

        completion_id = f"CMP-{req.cycle_id}-{uuid.uuid4().hex[:6].upper()}"
        final_status = "Completed (Flagged for Review)" if val_result.validation_status == "Needs Human Review" else "Completed"

        # Update Task_Cycles
        cycle["Status"] = "Completed"
        cycle["Completion Timestamp"] = _iso(now)
        cycle["Ticket ID"] = (req.ticket_id or "").strip().upper()
        cycle["Completion Proof"] = proof_url or submission_text[:180]
        cycle["Overdue Hours"] = overdue_hours
        cycle["Next Due Date"] = _iso(next_due_dt)
        cycle["Validation Status"] = val_result.validation_status

        # Append immutable Completion_Log
        completion_entry = {
            "Completion ID": completion_id,
            "Cycle ID": req.cycle_id,
            "Task ID": task["Task ID"],
            "Employee Identity": f"{user.name} ({user.email})",
            "Completion Timestamp": _iso(now),
            "Ticket ID": (req.ticket_id or "").strip().upper(),
            "Proof URL": proof_url or (req.proof_reference or "Inline Submission"),
            "AI Validation Result": f"{val_result.validation_status} ({int(val_result.confidence_score * 100)}%) - {val_result.explanation}",
            "Final Status": final_status,
            "Update Notes": submission_text,
            "OCR Extracted Text": val_result.extracted_text,
        }
        state["Completion_Log"].append(completion_entry)

        # Resolve any active alerts for this cycle so reminders stop immediately
        for alert in state["Alert_Log"]:
            if alert["Cycle ID"] == req.cycle_id and alert["Resolution Status"] != "Resolved":
                alert["Resolution Status"] = "Resolved"
                alert["Resolved Timestamp"] = _iso(now)

        # Automatically generate the next cycle
        newly_created = generate_task_cycles_locked(state, now)

        state["Audit_Log"].append(
            {
                "timestamp": _iso(now),
                "actor": user.email,
                "action": "TASK_COMPLETED",
                "details": f"Completed {req.cycle_id} (Completion ID: {completion_id}). Next cycle: {[c['Cycle ID'] for c in newly_created]}",
            }
        )

        refresh_derived_views(state, now)
        store.save(state)

    return {
        "message": "Task completion recorded and next recurring cycle generated.",
        "completion_record": completion_entry,
        "closed_cycle": cycle,
        "next_cycles_generated": newly_created,
        "validation": val_result.model_dump(),
    }


def _create_alert_and_email(
    state: dict[str, Any],
    now: datetime,
    cycle: dict[str, Any],
    task: dict[str, Any],
    alert_key: str,
    alert_type: str,
    recipients: list[str],
    subject: str,
    required_next_action: str,
    from_email: str | None = None,
    from_name: str = "OpsPilot AI Automation",
    custom_message: str | None = None,
    cta_label: str = "Open Acknowledgement Console",
    cta_url: str | None = None,
) -> dict[str, Any] | None:
    """Idempotent alert creation + email dispatch using unique Alert Key."""
    if any(a.get("Alert Key") == alert_key for a in state["Alert_Log"]):
        return None

    alert_id = f"ALT-{len(state['Alert_Log']) + 1:04d}"
    delay_minutes = max(0, int((now - parse_iso(cycle["Due Date"])).total_seconds() // 60))
    mgr_email = task.get("Manager Email", "manager@alloinnoware.com")
    sender_email = from_email or mgr_email
    ack_token = create_ack_token(alert_id, mgr_email)
    base_url = state["Settings"].get("DASHBOARD_BASE_URL", "http://localhost:5173")
    ack_link = f"{base_url}/manager/acknowledge?alertId={alert_id}&token={ack_token}"
    action_link = cta_url or (
        f"{base_url}/employee/tasks/{cycle['Cycle ID']}"
        if alert_type in ("EMPLOYEE_OVERDUE_NOTICE", "MANAGER_NUDGE_TO_EMPLOYEE")
        else ack_link
    )

    alert_entry = {
        "Alert ID": alert_id,
        "Cycle ID": cycle["Cycle ID"],
        "Task ID": task["Task ID"],
        "Task Name": task["Task Name"],
        "Assigned Employee": cycle["Assigned Employee"],
        "Due Date": cycle["Due Date"],
        "Delay Duration": f"{round(delay_minutes / 60.0, 2)} hrs ({delay_minutes} mins)",
        "Alert Key": alert_key,
        "Alert Type": alert_type,
        "Recipient Emails": ", ".join(recipients),
        "Alert Timestamp": _iso(now),
        "Acknowledgement Status": "Pending" if alert_type == "MANAGER_FIRST_ALERT" else "N/A",
        "Acknowledged By": "",
        "Acknowledgement Timestamp": "",
        "Manager Comments": custom_message or "",
        "Corrective Action": "",
        "Action Status": "Sent to Employee" if "EMPLOYEE" in alert_type else "Open",
        "Escalation Timestamp": _iso(now) if "ESCALATION" in alert_type else "",
        "Resolution Status": "Unresolved",
        "Ack Link": action_link,
    }
    state["Alert_Log"].append(alert_entry)

    submitted_proof = cycle.get("Ticket ID") or cycle.get("Completion Proof") or "Not yet submitted"
    message_paragraph = custom_message or required_next_action

    html_preview = (
        f"<div style='font-family:Inter,Arial,sans-serif;color:#0F172A;max-width:640px;border:1px solid #E2E8F0;border-radius:12px;padding:24px;background:#FFFFFF;'>"
        f"<p style='font-size:12px;text-transform:uppercase;letter-spacing:0.08em;color:#2563EB;font-weight:700;margin:0 0 8px;'>Allo Innoware · OpsPilot AI</p>"
        f"<h2 style='margin:0 0 12px;color:#0F172A;'>{subject}</h2>"
        f"<p style='font-size:14px;color:#334155;line-height:1.5;'>{message_paragraph}</p>"
        f"<table style='width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;'>"
        f"<tr><td style='padding:6px 0;color:#64748B;'>Employee</td><td style='font-weight:600;'>{cycle['Assigned Employee']}</td></tr>"
        f"<tr><td style='padding:6px 0;color:#64748B;'>Task / Cycle</td><td style='font-weight:600;'>{task['Task Name']} ({cycle['Cycle ID']})</td></tr>"
        f"<tr><td style='padding:6px 0;color:#64748B;'>Deadline</td><td style='font-weight:600;'>{cycle['Due Date']}</td></tr>"
        f"<tr><td style='padding:6px 0;color:#64748B;'>Delay</td><td style='font-weight:600;color:#DC2626;'>{alert_entry['Delay Duration']}</td></tr>"
        f"<tr><td style='padding:6px 0;color:#64748B;'>Proof Status</td><td style='font-weight:600;'>{submitted_proof}</td></tr>"
        f"</table>"
        f"<a href='{action_link}' style='display:inline-block;background:#2563EB;color:#FFFFFF;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;font-size:13px;'>{cta_label}</a>"
        f"</div>"
    )
    text_preview = (
        f"{subject}\nFrom: {from_name} <{sender_email}>\nTo: {', '.join(recipients)}\n"
        f"Task: {task['Task Name']} ({cycle['Cycle ID']})\nDue: {cycle['Due Date']}\n"
        f"Delay: {alert_entry['Delay Duration']}\nMessage: {message_paragraph}\nLink: {action_link}"
    )

    delivery = send_real_email_if_configured(
        to_emails=recipients,
        subject=subject,
        html_body=html_preview,
        text_body=text_preview,
        from_email=sender_email,
    )

    email_record = {
        "email_id": f"EML-{len(state['Email_Outbox']) + 1:04d}",
        "alert_id": alert_id,
        "alert_key": alert_key,
        "alert_type": alert_type,
        "from_name": from_name,
        "from_email": sender_email,
        "to": recipients,
        "subject": subject,
        "sent_at": _iso(now),
        "delivery_status": delivery["delivery_status"],
        "html_preview": html_preview,
        "text_preview": text_preview,
        "body": {
            "employee_name": cycle["Assigned Employee"],
            "task_name": task["Task Name"],
            "cycle_id": cycle["Cycle ID"],
            "due_date": cycle["Due Date"],
            "delay_duration": alert_entry["Delay Duration"],
            "submitted_ticket_or_proof": submitted_proof,
            "acknowledgement_status": alert_entry["Acknowledgement Status"],
            "dashboard_link": action_link,
            "required_next_action": message_paragraph,
        },
    }
    state["Email_Outbox"].append(email_record)
    return alert_entry


def run_monitoring_cycle() -> dict[str, Any]:
    """
    Execute scheduled SLA automation idempotently:
    1. Generate any missing recurring task cycles
    2. Detect overdue cycles
    3. Send Manager First Alert (due + manager_alert_delay)
    4. Escalate unacknowledged Manager Alerts to Leadership (first_alert + manager_ack_sla)
    5. Escalate unresolved tasks to Leadership (due + leadership_escalation_sla)
    6. Send consolidated reminders every reminder_frequency minutes while unresolved
    """
    with store.acquire_lock():
        state = store.load()
        now = store.get_now(state)
        cfg = state["Settings"]
        sla = get_sla_minutes(cfg)
        task_map = {t["Task ID"]: t for t in state["Task_Master"]}

        new_cycles = generate_task_cycles_locked(state, now)
        alerts_triggered: list[dict[str, Any]] = []

        for cycle in state["Task_Cycles"]:
            if cycle["Status"] == "Completed":
                continue
            task = task_map.get(cycle["Task ID"])
            if not task or not task.get("Active Status", True):
                continue

            due_dt = parse_iso(cycle["Due Date"])
            if now <= due_dt:
                continue

            minutes_overdue = (now - due_dt).total_seconds() / 60.0
            cycle_id = cycle["Cycle ID"]
            employee_email = cycle.get("Employee Email") or task.get("Employee Email", "")
            manager_email = task.get("Manager Email") or cfg.get("MANAGER_EMAIL", "manager@alloinnoware.com")
            leadership_email = task.get("Leadership Email") or cfg.get("LEADERSHIP_EMAIL", "leadership@alloinnoware.com")

            # 0. Automated Manager-to-Employee Missed-Deadline Notice (immediately when deadline is missed)
            if minutes_overdue > 0 and employee_email:
                emp_key = f"{cycle_id}_EMPLOYEE_OVERDUE_NOTICE"
                created_emp_notice = _create_alert_and_email(
                    state=state,
                    now=now,
                    cycle=cycle,
                    task=task,
                    alert_key=emp_key,
                    alert_type="EMPLOYEE_OVERDUE_NOTICE",
                    recipients=[employee_email],
                    subject=f"[Action Required — From Manager] Missed Deadline: {task['Task Name']} ({cycle_id})",
                    required_next_action=(
                        f"Hi {cycle['Assigned Employee']}, your submission for '{task['Task Name']}' ({cycle_id}) "
                        f"is past its deadline ({cycle['Due Date']}). Please submit your {task.get('Proof Type', 'proof')} "
                        "immediately in OpsPilot AI to avoid Leadership escalation."
                    ),
                    from_email=manager_email,
                    from_name="Operations Manager (via OpsPilot AI)",
                    cta_label="Submit Proof Now in Employee Portal",
                )
                if created_emp_notice:
                    alerts_triggered.append(created_emp_notice)

            # 1. Manager First Alert (15 min prod / 1 min demo)
            if minutes_overdue >= sla["manager_alert_delay"]:
                mgr_key = f"{cycle_id}_MANAGER_FIRST_ALERT"
                created_alert = _create_alert_and_email(
                    state=state,
                    now=now,
                    cycle=cycle,
                    task=task,
                    alert_key=mgr_key,
                    alert_type="MANAGER_FIRST_ALERT",
                    recipients=[manager_email],
                    subject=f"[OpsPilot Alert] Overdue Task: {task['Task Name']} ({cycle_id}) - {cycle['Assigned Employee']}",
                    required_next_action="Acknowledge alert in OpsPilot AI, follow up with employee, and log corrective action.",
                )
                if created_alert:
                    alerts_triggered.append(created_alert)

            # 2. Manager Acknowledgement Overdue -> Leadership Notification (2h prod / 2 min demo)
            first_alert = next(
                (a for a in state["Alert_Log"] if a.get("Alert Key") == f"{cycle_id}_MANAGER_FIRST_ALERT"),
                None,
            )
            if first_alert and first_alert.get("Acknowledgement Status") == "Pending":
                first_alert_dt = parse_iso(first_alert["Alert Timestamp"])
                mins_since_alert = (now - first_alert_dt).total_seconds() / 60.0
                if mins_since_alert >= sla["manager_ack_sla"]:
                    ack_esc_key = f"{cycle_id}_MANAGER_ACK_OVERDUE_ESCALATION"
                    created_ack_esc = _create_alert_and_email(
                        state=state,
                        now=now,
                        cycle=cycle,
                        task=task,
                        alert_key=ack_esc_key,
                        alert_type="MANAGER_ACK_OVERDUE_ESCALATION",
                        recipients=[leadership_email, manager_email],
                        subject=f"[Leadership Notice] Unacknowledged Manager Alert: {task['Task Name']} ({cycle_id})",
                        required_next_action="Manager did not acknowledge within SLA. Leadership intervention and immediate follow-up required.",
                    )
                    if created_ack_esc:
                        alerts_triggered.append(created_ack_esc)

            # 3. Task Unresolved past Leadership Escalation SLA (4h prod / 4 min demo)
            if minutes_overdue >= sla["leadership_escalation_sla"]:
                esc_key = f"{cycle_id}_LEADERSHIP_ESCALATION"
                created_esc = _create_alert_and_email(
                    state=state,
                    now=now,
                    cycle=cycle,
                    task=task,
                    alert_key=esc_key,
                    alert_type="LEADERSHIP_ESCALATION",
                    recipients=[leadership_email, manager_email],
                    subject=f"[CRITICAL ESCALATION] Unresolved Task Past SLA: {task['Task Name']} ({cycle_id})",
                    required_next_action="Task remains unresolved beyond leadership escalation SLA. Review proof/status and enforce resolution.",
                )
                if created_esc:
                    alerts_triggered.append(created_esc)

                # 4. Consolidated 24h Reminder (only after leadership escalation, stops once completed)
                rem_freq = max(1, sla["reminder_frequency"])
                mins_past_esc = minutes_overdue - sla["leadership_escalation_sla"]
                if mins_past_esc >= rem_freq:
                    bucket = int(mins_past_esc // rem_freq)
                    rem_key = f"{cycle_id}_CONSOLIDATED_REMINDER_{bucket}"
                    created_rem = _create_alert_and_email(
                        state=state,
                        now=now,
                        cycle=cycle,
                        task=task,
                        alert_key=rem_key,
                        alert_type="CONSOLIDATED_REMINDER",
                        recipients=[leadership_email, manager_email],
                        subject=f"[Consolidated Reminder #{bucket}] Still Unresolved: {task['Task Name']} ({cycle_id})",
                        required_next_action="Task remains open. Reminders continue every cycle until employee submits valid completion.",
                    )
                    if created_rem:
                        alerts_triggered.append(created_rem)

        state["meta"]["last_automation_run"] = _iso(now)
        refresh_derived_views(state, now)
        store.save(state)

    return {
        "executed_at": _iso(now),
        "demo_mode": bool(cfg.get("DEMO_MODE", False)),
        "sla_minutes": sla,
        "new_cycles_generated": len(new_cycles),
        "new_alerts_triggered": len(alerts_triggered),
        "alerts_triggered": alerts_triggered,
    }


def record_manager_acknowledgement(req: ManagerAckRequest, user: UserOut) -> dict[str, Any]:
    """
    Record manager acknowledgement, comments, and corrective action.
    NEVER marks the employee's task cycle as completed.
    """
    with store.acquire_lock():
        state = store.load()
        now = store.get_now(state)
        alert = next((a for a in state["Alert_Log"] if a["Alert ID"] == req.alert_id), None)
        if not alert:
            raise HTTPException(status_code=404, detail=f"Alert '{req.alert_id}' not found")

        alert["Acknowledgement Status"] = "Acknowledged"
        alert["Acknowledged By"] = f"{user.name} ({user.email})"
        alert["Acknowledgement Timestamp"] = _iso(now)
        alert["Manager Comments"] = req.comment.strip()
        alert["Corrective Action"] = req.corrective_action.strip()
        alert["Action Status"] = req.action_status

        state["Audit_Log"].append(
            {
                "timestamp": _iso(now),
                "actor": user.email,
                "action": "MANAGER_ACKNOWLEDGED_ALERT",
                "details": f"Manager acknowledged {req.alert_id} for cycle {alert['Cycle ID']} ({req.action_status}). Task cycle remains open until employee completes it.",
            }
        )
        refresh_derived_views(state, now)
        store.save(state)
        return alert


def send_manual_manager_nudge(req: ManagerNudgeRequest, user: UserOut) -> dict[str, Any]:
    """
    Allow an authenticated Manager or Leadership user to send an immediate
    reminder/overdue warning email directly to the assigned employee for an open cycle.
    """
    with store.acquire_lock():
        state = store.load()
        now = store.get_now(state)
        cycle = next((c for c in state["Task_Cycles"] if c["Cycle ID"] == req.cycle_id), None)
        if not cycle:
            raise HTTPException(status_code=404, detail=f"Cycle '{req.cycle_id}' not found")
        if cycle["Status"] == "Completed":
            raise HTTPException(status_code=409, detail="Cycle is already completed; no reminder needed.")

        task = next((t for t in state["Task_Master"] if t["Task ID"] == cycle["Task ID"]), None)
        if not task:
            raise HTTPException(status_code=404, detail="Parent task definition not found")

        employee_email = cycle.get("Employee Email") or task.get("Employee Email")
        if not employee_email:
            raise HTTPException(status_code=400, detail="No employee email configured for this task")

        unique_key = f"{req.cycle_id}_MANAGER_NUDGE_{uuid.uuid4().hex[:6].upper()}"
        subject = req.subject or f"[{req.urgency} — From {user.name}] {task['Task Name']} ({req.cycle_id})"
        alert = _create_alert_and_email(
            state=state,
            now=now,
            cycle=cycle,
            task=task,
            alert_key=unique_key,
            alert_type="MANAGER_NUDGE_TO_EMPLOYEE",
            recipients=[employee_email],
            subject=subject,
            required_next_action=req.custom_message,
            from_email=user.email,
            from_name=user.name,
            custom_message=req.custom_message,
            cta_label="Open Task & Submit Proof",
        )
        state["Audit_Log"].append(
            {
                "timestamp": _iso(now),
                "actor": user.email,
                "action": "MANAGER_SENT_EMPLOYEE_MAIL",
                "details": f"Sent {req.urgency} email to {employee_email} for cycle {req.cycle_id}",
            }
        )
        refresh_derived_views(state, now)
        store.save(state)
        email_rec = next((e for e in state["Email_Outbox"] if e["alert_key"] == unique_key), None)
        return {"alert": alert, "email": email_rec}


def create_task_master(req: TaskMasterCreate, user: UserOut) -> dict[str, Any]:
    with store.acquire_lock():
        state = store.load()
        now = store.get_now(state)
        existing_ids = {t["Task ID"] for t in state["Task_Master"]}
        idx = len(existing_ids) + 1
        while f"T{idx:03d}" in existing_ids:
            idx += 1
        task_id = f"T{idx:03d}"

        new_task = {
            "Task ID": task_id,
            "Task Name": req.task_name,
            "Description": req.description,
            "Assigned Employee": req.assigned_employee,
            "Employee Email": req.employee_email.lower(),
            "Frequency": req.frequency,
            "Interval Days": req.interval_days,
            "Proof Type": req.proof_type,
            "Due Time": req.due_time,
            "Working Days Only": req.working_days_only,
            "Grace Period": req.grace_period_minutes,
            "Manager Email": req.manager_email.lower(),
            "Leadership Email": req.leadership_email.lower(),
            "Active Status": req.active_status,
            "Recurrence Mode": req.recurrence_mode,
        }
        state["Task_Master"].append(new_task)
        state["Settings"]["EMPLOYEE_EMAIL_MAP"][req.assigned_employee] = req.employee_email.lower()
        generate_task_cycles_locked(state, now)
        state["Audit_Log"].append(
            {
                "timestamp": _iso(now),
                "actor": user.email,
                "action": "TASK_CREATED",
                "details": f"Created task {task_id}: {req.task_name} assigned to {req.assigned_employee}",
            }
        )
        refresh_derived_views(state, now)
        store.save(state)
        return new_task


def update_task_master(task_id: str, req: TaskMasterUpdate, user: UserOut) -> dict[str, Any]:
    with store.acquire_lock():
        state = store.load()
        now = store.get_now(state)
        task = next((t for t in state["Task_Master"] if t["Task ID"] == task_id), None)
        if not task:
            raise HTTPException(status_code=404, detail=f"Task '{task_id}' not found")

        mapping = {
            "task_name": "Task Name",
            "description": "Description",
            "assigned_employee": "Assigned Employee",
            "employee_email": "Employee Email",
            "frequency": "Frequency",
            "interval_days": "Interval Days",
            "proof_type": "Proof Type",
            "due_time": "Due Time",
            "working_days_only": "Working Days Only",
            "grace_period_minutes": "Grace Period",
            "manager_email": "Manager Email",
            "leadership_email": "Leadership Email",
            "active_status": "Active Status",
            "recurrence_mode": "Recurrence Mode",
        }
        for attr, col in mapping.items():
            val = getattr(req, attr)
            if val is not None:
                task[col] = val.lower() if "email" in attr and isinstance(val, str) else val

        state["Audit_Log"].append(
            {
                "timestamp": _iso(now),
                "actor": user.email,
                "action": "TASK_UPDATED",
                "details": f"Updated task {task_id}",
            }
        )
        refresh_derived_views(state, now)
        store.save(state)
        return task


def compute_cycle_risk_prediction(cycle: dict[str, Any], state: dict[str, Any], now: datetime) -> dict[str, Any]:
    task = next((t for t in state["Task_Master"] if t["Task ID"] == cycle["Task ID"]), {})
    emp_name = cycle["Assigned Employee"]
    emp_id = "EMP-" + emp_name.split()[-1].upper() if emp_name else "EMP-A"

    emp_cycles = [c for c in state["Task_Cycles"] if c["Assigned Employee"] == emp_name]
    hist_delays = sum(1 for c in emp_cycles if float(c.get("Overdue Hours", 0) or 0) > 0)
    prev_overdue = sum(1 for c in emp_cycles if c["Status"] == "Overdue")
    unresolved_cnt = sum(1 for c in emp_cycles if c["Status"] in ("Pending", "Overdue"))

    durations: list[float] = []
    for c in emp_cycles:
        if c["Status"] == "Completed" and c.get("Completion Timestamp") and c.get("Created Timestamp"):
            d = (parse_iso(c["Completion Timestamp"]) - parse_iso(c["Created Timestamp"])).total_seconds() / 3600.0
            durations.append(max(0.5, d))
    avg_dur = round(sum(durations) / len(durations), 2) if durations else 4.0

    due_dt = parse_iso(cycle["Due Date"])
    rem_hours = round((due_dt - now).total_seconds() / 3600.0, 2)

    req = RiskPredictionRequest(
        employee_id=emp_id,
        task_frequency_days=int(task.get("Interval Days", 7)),
        historical_delay_count=hist_delays,
        avg_completion_duration_hours=avg_dur,
        previous_overdue_tasks=prev_overdue,
        day_of_week=now.weekday(),
        remaining_hours_before_deadline=rem_hours,
        unresolved_cycle_count=unresolved_cnt,
    )
    return ml_risk_service.predict(req).model_dump()


def compute_analytics_payload(
    state: dict[str, Any],
    now: datetime,
    employee_filter: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
) -> dict[str, Any]:
    task_map = {t["Task ID"]: t for t in state["Task_Master"]}
    cycles = list(state["Task_Cycles"])
    alerts = list(state["Alert_Log"])

    if employee_filter and employee_filter != "All":
        cycles = [c for c in cycles if c["Assigned Employee"] == employee_filter]
        cycle_ids = {c["Cycle ID"] for c in cycles}
        alerts = [a for a in alerts if a["Cycle ID"] in cycle_ids]

    if start_date:
        cycles = [c for c in cycles if c["Due Date"][:10] >= start_date]
    if end_date:
        cycles = [c for c in cycles if c["Due Date"][:10] <= end_date]

    total = len(cycles)
    completed = sum(1 for c in cycles if c["Status"] == "Completed")
    pending = sum(1 for c in cycles if c["Status"] == "Pending")
    overdue = sum(1 for c in cycles if c["Status"] == "Overdue")
    completion_pct = round((completed / total) * 100.0, 1) if total > 0 else 0.0
    escalated = len({a["Cycle ID"] for a in alerts if "ESCALATION" in str(a.get("Alert Type", "")) and a.get("Resolution Status") != "Resolved"})

    # Employee-wise breakdown
    employees = sorted({c["Assigned Employee"] for c in state["Task_Cycles"]})
    emp_breakdown = []
    for emp in employees:
        if employee_filter and employee_filter != "All" and emp != employee_filter:
            continue
        ec = [c for c in cycles if c["Assigned Employee"] == emp]
        e_total = len(ec)
        e_comp = sum(1 for c in ec if c["Status"] == "Completed")
        e_pend = sum(1 for c in ec if c["Status"] == "Pending")
        e_over = sum(1 for c in ec if c["Status"] == "Overdue")
        emp_breakdown.append(
            {
                "employee": emp,
                "completed": e_comp,
                "pending": e_pend,
                "overdue": e_over,
                "completion_rate": round((e_comp / e_total) * 100.0, 1) if e_total else 0.0,
            }
        )

    # Frequency distribution
    freq_counts: dict[str, int] = {}
    for c in cycles:
        freq = task_map.get(c["Task ID"], {}).get("Frequency", "Unknown")
        freq_counts[freq] = freq_counts.get(freq, 0) + 1
    frequency_distribution = [{"frequency": k, "count": v} for k, v in freq_counts.items()]

    # Monthly trend (grouped by YYYY-MM from Due Date)
    month_buckets: dict[str, dict[str, Any]] = {}
    for c in cycles:
        ym = c["Due Date"][:7]
        b = month_buckets.setdefault(ym, {"month": ym, "completed": 0, "pending": 0, "overdue": 0})
        if c["Status"] == "Completed":
            b["completed"] += 1
        elif c["Status"] == "Overdue":
            b["overdue"] += 1
        else:
            b["pending"] += 1
    monthly_trends = [month_buckets[k] for k in sorted(month_buckets.keys())]

    # Overdue risk distribution across open cycles
    risk_counts = {"Low": 0, "Medium": 0, "High": 0}
    open_cycle_risks = []
    for c in cycles:
        if c["Status"] != "Completed":
            pred = compute_cycle_risk_prediction(c, state, now)
            lvl = pred["risk_level"]
            risk_counts[lvl] = risk_counts.get(lvl, 0) + 1
            open_cycle_risks.append({"cycle_id": c["Cycle ID"], "task_id": c["Task ID"], "employee": c["Assigned Employee"], **pred})
    risk_distribution = [{"risk_level": k, "count": v} for k, v in risk_counts.items()]

    return {
        "kpis": {
            "total_tasks": total,
            "completed_tasks": completed,
            "pending_tasks": pending,
            "overdue_tasks": overdue,
            "completion_percentage": completion_pct,
            "escalated_tasks": escalated,
        },
        "employee_breakdown": emp_breakdown,
        "frequency_distribution": frequency_distribution,
        "monthly_trends": monthly_trends,
        "risk_distribution": risk_distribution,
        "open_cycle_risks": open_cycle_risks,
    }
