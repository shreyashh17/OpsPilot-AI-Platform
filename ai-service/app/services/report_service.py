from __future__ import annotations

import json
from typing import Any

from app.ops_engine import compute_analytics_payload, refresh_derived_views
from app.services.gemini_service import generate_gemini_text, is_gemini_configured
from app.store import store


async def generate_daily_manager_report() -> dict[str, Any]:
    """
    Generate the Daily Manager Report with ALL numerical metrics computed strictly
    from actual database records, plus AI-generated (or deterministic) observations & actions.
    """
    state = store.load()
    now = store.get_now(state)
    refresh_derived_views(state, now)

    today_str = now.strftime("%Y-%m-%d")
    active_tasks = [t for t in state["Task_Master"] if t.get("Active Status", True)]
    cycles = state["Task_Cycles"]
    alerts = state["Alert_Log"]
    completions = state["Completion_Log"]

    completed_today = [c for c in completions if str(c.get("Completion Timestamp", "")).startswith(today_str)]
    pending_cycles = [c for c in cycles if c["Status"] == "Pending"]
    overdue_cycles = [c for c in cycles if c["Status"] == "Overdue"]

    unacked_alerts = [
        a
        for a in alerts
        if a.get("Alert Type") == "MANAGER_FIRST_ALERT"
        and a.get("Acknowledgement Status") == "Pending"
        and a.get("Resolution Status") != "Resolved"
    ]
    leadership_escalations = [
        a
        for a in alerts
        if "ESCALATION" in str(a.get("Alert Type", "")) and a.get("Resolution Status") != "Resolved"
    ]

    analytics = compute_analytics_payload(state, now)

    metrics = {
        "report_date": today_str,
        "generated_at": now.isoformat(timespec="seconds"),
        "total_active_tasks": len(active_tasks),
        "tasks_completed_today": len(completed_today),
        "tasks_still_pending": len(pending_cycles),
        "overdue_tasks": len(overdue_cycles),
        "team_completion_percentage": analytics["kpis"]["completion_percentage"],
        "unacknowledged_manager_alerts": len(unacked_alerts),
        "leadership_escalations": len(leadership_escalations),
        "employee_wise_status": state["Manager_Dashboard"],
        "overdue_details": [
            {
                "cycle_id": c["Cycle ID"],
                "task_id": c["Task ID"],
                "employee": c["Assigned Employee"],
                "due_date": c["Due Date"],
                "overdue_hours": c["Overdue Hours"],
            }
            for c in overdue_cycles
        ],
        "escalation_details": [
            {
                "alert_id": a["Alert ID"],
                "cycle_id": a["Cycle ID"],
                "employee": a.get("Assigned Employee", ""),
                "alert_type": a["Alert Type"],
                "delay_duration": a.get("Delay Duration", ""),
                "ack_status": a.get("Acknowledgement Status", ""),
            }
            for a in leadership_escalations
        ],
    }

    # Deterministic observations & suggested actions
    observations: list[str] = []
    suggested_actions: list[str] = []

    if overdue_cycles:
        observations.append(
            f"{len(overdue_cycles)} task cycle(s) are currently overdue, affecting {', '.join(sorted({c['Assigned Employee'] for c in overdue_cycles}))}."
        )
        suggested_actions.append("Prioritize immediate follow-up on overdue cycles and enforce proof submission.")
    else:
        observations.append("Zero overdue cycles reported at the time of report generation.")

    if unacked_alerts:
        observations.append(f"{len(unacked_alerts)} manager alert(s) remain unacknowledged within SLA.")
        suggested_actions.append("Review pending alerts in Manager Acknowledgement and record corrective actions.")

    if leadership_escalations:
        observations.append(f"{len(leadership_escalations)} unresolved issue(s) have escalated to Leadership.")
        suggested_actions.append("Coordinate with Leadership on escalated items and verify blocker resolution.")

    if not suggested_actions:
        suggested_actions.append("Maintain current operational cadence; monitor upcoming deadlines.")

    ai_narrative = (
        f"Daily Operations Report ({today_str}): {metrics['total_active_tasks']} active recurring tasks, "
        f"{metrics['tasks_completed_today']} completed today, {metrics['tasks_still_pending']} pending, "
        f"{metrics['overdue_tasks']} overdue, {metrics['unacknowledged_manager_alerts']} unacknowledged manager alert(s), "
        f"and {metrics['leadership_escalations']} leadership escalation(s). "
        f"Overall cycle completion rate stands at {metrics['team_completion_percentage']}%."
    )
    engine = "deterministic_summary"

    if is_gemini_configured():
        sys_inst = (
            "You are an AI Operations Analyst for Allo Innoware. Write a concise executive daily manager brief "
            "using ONLY the exact verified numerical metrics in the JSON below. Do not alter or invent any numbers."
        )
        gemini_text = await generate_gemini_text(sys_inst, json.dumps(metrics, indent=2))
        if gemini_text:
            ai_narrative = gemini_text
            engine = "gemini_grounded"

    return {
        "metrics": metrics,
        "ai_observations": observations,
        "suggested_actions": suggested_actions,
        "executive_summary": ai_narrative,
        "summary_engine": engine,
    }
