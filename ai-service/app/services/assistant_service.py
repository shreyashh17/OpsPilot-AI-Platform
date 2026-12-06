from __future__ import annotations

import json
from typing import Any

from app.ops_engine import compute_analytics_payload, refresh_derived_views
from app.services.gemini_service import generate_gemini_text, is_gemini_configured
from app.store import store


def _build_ground_truth_snapshot() -> dict[str, Any]:
    state = store.load()
    now = store.get_now(state)
    refresh_derived_views(state, now)

    task_map = {t["Task ID"]: t for t in state["Task_Master"]}
    cycles = state["Task_Cycles"]
    alerts = state["Alert_Log"]
    mgr_dash = state["Manager_Dashboard"]

    overdue_cycles = [
        {
            "cycle_id": c["Cycle ID"],
            "task_id": c["Task ID"],
            "task_name": task_map.get(c["Task ID"], {}).get("Task Name", c["Task ID"]),
            "employee": c["Assigned Employee"],
            "due_date": c["Due Date"],
            "overdue_hours": c["Overdue Hours"],
            "status": c["Status"],
        }
        for c in cycles
        if c["Status"] == "Overdue"
    ]

    pending_by_emp = sorted(
        [
            {
                "employee": row["Employee"],
                "pending_tasks": row["Pending Tasks"],
                "overdue_tasks": row["Overdue Tasks"],
                "completed_tasks": row["Completed Tasks"],
                "completion_percentage": row["Completion Percentage"],
                "acknowledgement_status": row["Acknowledgement Status"],
                "escalation_counts": row["Escalation Counts"],
            }
            for row in mgr_dash
        ],
        key=lambda x: (x["pending_tasks"] + x["overdue_tasks"]),
        reverse=True,
    )

    unresolved_escalations = [
        {
            "alert_id": a["Alert ID"],
            "cycle_id": a["Cycle ID"],
            "task_name": a.get("Task Name", ""),
            "employee": a.get("Assigned Employee", ""),
            "alert_type": a["Alert Type"],
            "delay_duration": a.get("Delay Duration", ""),
            "ack_status": a.get("Acknowledgement Status", ""),
            "action_status": a.get("Action Status", ""),
        }
        for a in alerts
        if "ESCALATION" in str(a.get("Alert Type", "")) and a.get("Resolution Status") != "Resolved"
    ]

    unacked_manager_alerts = [
        {
            "alert_id": a["Alert ID"],
            "cycle_id": a["Cycle ID"],
            "task_name": a.get("Task Name", ""),
            "employee": a.get("Assigned Employee", ""),
            "alert_timestamp": a.get("Alert Timestamp", ""),
        }
        for a in alerts
        if a.get("Alert Type") == "MANAGER_FIRST_ALERT"
        and a.get("Acknowledgement Status") == "Pending"
        and a.get("Resolution Status") != "Resolved"
    ]

    analytics = compute_analytics_payload(state, now)

    return {
        "as_of": now.isoformat(timespec="seconds"),
        "kpis": analytics["kpis"],
        "employee_summary": pending_by_emp,
        "overdue_cycles": overdue_cycles,
        "unresolved_escalations": unresolved_escalations,
        "unacknowledged_manager_alerts": unacked_manager_alerts,
        "recent_completions": state["Completion_Log"][-5:],
    }


async def answer_ops_question(question: str) -> dict[str, Any]:
    """
    Answer manager/leadership operational questions strictly grounded in live operational records.
    Never fabricates task statuses, employee performance, or completion details.
    """
    snapshot = _build_ground_truth_snapshot()
    q = question.lower().strip()

    # Deterministic grounded analysis
    emp_summary = snapshot["employee_summary"]
    overdue = snapshot["overdue_cycles"]
    escalations = snapshot["unresolved_escalations"]
    unacked = snapshot["unacknowledged_manager_alerts"]
    kpis = snapshot["kpis"]

    recommended_actions: list[str] = []
    if overdue:
        recommended_actions.append(
            f"Follow up immediately on {len(overdue)} overdue cycle(s): {', '.join(c['cycle_id'] + ' (' + c['employee'] + ')' for c in overdue)}."
        )
    if unacked:
        recommended_actions.append(
            f"Acknowledge {len(unacked)} pending manager alert(s) and record corrective actions before SLA escalation."
        )
    if escalations:
        recommended_actions.append(
            f"Review {len(escalations)} leadership escalation(s) and enforce immediate completion proof submission."
        )
    if not recommended_actions:
        recommended_actions.append("All active tasks are on track. Continue routine SLA monitoring.")

    # Build deterministic direct answer
    if "most pending" in q or "pending" in q and "employee" in q:
        if emp_summary and (emp_summary[0]["pending_tasks"] + emp_summary[0]["overdue_tasks"]) > 0:
            top = emp_summary[0]
            fallback_answer = (
                f"Based on live operational records as of {snapshot['as_of']}, **{top['employee']}** has the highest open workload "
                f"with **{top['pending_tasks']} pending** and **{top['overdue_tasks']} overdue** task(s) "
                f"({top['completion_percentage']}% completion rate)."
            )
        else:
            fallback_answer = "All employees currently have 0 pending or overdue tasks."
    elif "overdue" in q:
        if overdue:
            lines = [
                f"- **{c['cycle_id']}** ({c['task_name']} — {c['employee']}): overdue by **{c['overdue_hours']} hrs** (due {c['due_date']})"
                for c in overdue
            ]
            fallback_answer = f"There are **{len(overdue)} overdue task(s)** as of {snapshot['as_of']}:\n" + "\n".join(lines)
        else:
            fallback_answer = f"There are **0 overdue tasks** as of {snapshot['as_of']}."
    elif "escalat" in q or "leadership" in q:
        if escalations:
            lines = [
                f"- **{e['alert_id']}** ({e['cycle_id']} — {e['task_name']}, {e['employee']}): {e['alert_type']} | Delay: {e['delay_duration']}"
                for e in escalations
            ]
            fallback_answer = f"There are **{len(escalations)} active leadership escalation(s)**:\n" + "\n".join(lines)
        else:
            fallback_answer = "There are currently **0 unresolved leadership escalations**."
    elif "repeated delay" in q or "delay" in q:
        delayed_emps = [e for e in emp_summary if e["overdue_tasks"] > 0 or e["escalation_counts"] > 0]
        if delayed_emps:
            lines = [
                f"- **{e['employee']}**: {e['overdue_tasks']} current overdue, {e['escalation_counts']} escalation event(s), {e['completion_percentage']}% completion rate"
                for e in delayed_emps
            ]
            fallback_answer = "Employees with active delays or escalation history:\n" + "\n".join(lines)
        else:
            fallback_answer = "No employees currently show active overdue delays or escalation counts in the database."
    elif "completion percentage" in q or "completion rate" in q or "team" in q:
        fallback_answer = (
            f"Team completion rate is **{kpis['completion_percentage']}%** "
            f"({kpis['completed_tasks']} completed out of {kpis['total_tasks']} total cycles; "
            f"{kpis['pending_tasks']} pending, {kpis['overdue_tasks']} overdue, {kpis['escalated_tasks']} escalated)."
        )
    else:
        fallback_answer = (
            f"**OpsPilot Live Summary ({snapshot['as_of']}):** "
            f"{kpis['total_tasks']} total cycles | {kpis['completed_tasks']} completed ({kpis['completion_percentage']}%) | "
            f"{kpis['pending_tasks']} pending | {kpis['overdue_tasks']} overdue | "
            f"{len(unacked)} unacknowledged manager alert(s) | {len(escalations)} active leadership escalation(s)."
        )

    engine = "grounded_database_query"
    answer = fallback_answer

    if is_gemini_configured():
        sys_prompt = (
            "You are the OpsPilot AI Operations Assistant for Allo Innoware. "
            "Answer the manager's question using ONLY the verified JSON operational snapshot provided below. "
            "Do NOT invent or estimate any numbers, task statuses, or employee metrics not present in the JSON. "
            "Be concise, factual, and end with concrete corrective actions grounded in the data."
        )
        usr_prompt = f"Question: {question}\n\nVerified Operational Snapshot:\n{json.dumps(snapshot, indent=2)}"
        ai_text = await generate_gemini_text(sys_prompt, usr_prompt)
        if ai_text:
            answer = ai_text
            engine = "gemini_grounded"

    return {
        "question": question,
        "answer": answer,
        "engine": engine,
        "recommended_actions": recommended_actions,
        "ground_truth_snapshot": snapshot,
    }
