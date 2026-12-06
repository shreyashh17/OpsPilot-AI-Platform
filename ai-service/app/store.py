from __future__ import annotations

import json
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from app.config import settings


IST = timezone(timedelta(hours=5, minutes=30))


def _iso(dt: datetime) -> str:
    return dt.astimezone(IST).isoformat(timespec="seconds")


def parse_iso(ts: str) -> datetime:
    dt = datetime.fromisoformat(ts)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=IST)
    return dt.astimezone(IST)


def build_initial_seed(now: datetime | None = None) -> dict[str, Any]:
    """Build the clean initial 7-sheet operational state matching Google Sheets template."""
    base_now = (now or datetime.now(IST)).replace(microsecond=0)

    # Set T001 due today at 18:00 (or in 2 hours if already past 18:00, so employee sees active today task)
    today_due = base_now.replace(hour=18, minute=0, second=0)
    if today_due <= base_now:
        today_due = base_now + timedelta(hours=2)

    due_7d = (base_now + timedelta(days=7)).replace(hour=18, minute=0, second=0)
    due_15d = (base_now + timedelta(days=15)).replace(hour=18, minute=0, second=0)
    due_30d = (base_now + timedelta(days=30)).replace(hour=18, minute=0, second=0)

    task_master = [
        {
            "Task ID": "T001",
            "Task Name": "Daily Operations Update",
            "Description": "Share daily operational status summary in the designated WhatsApp Operations group and upload proof screenshot in OpsPilot AI.",
            "Assigned Employee": "Employee A",
            "Employee Email": "employee.a@alloinnoware.com",
            "Frequency": "Daily",
            "Interval Days": 1,
            "Proof Type": "WhatsApp Proof",
            "Due Time": "18:00",
            "Working Days Only": True,
            "Grace Period": 15,
            "Manager Email": "manager@alloinnoware.com",
            "Leadership Email": "leadership@alloinnoware.com",
            "Active Status": True,
            "Recurrence Mode": "Fixed_Calendar",
        },
        {
            "Task ID": "T002",
            "Task Name": "Portal Task A",
            "Description": "Submit weekly vendor reconciliation and compliance checklist on the company portal and record the generated Ticket ID.",
            "Assigned Employee": "Employee B",
            "Employee Email": "employee.b@alloinnoware.com",
            "Frequency": "7-Day",
            "Interval Days": 7,
            "Proof Type": "Ticket ID",
            "Due Time": "18:00",
            "Working Days Only": False,
            "Grace Period": 15,
            "Manager Email": "manager@alloinnoware.com",
            "Leadership Email": "leadership@alloinnoware.com",
            "Active Status": True,
            "Recurrence Mode": "Completion_Based",
        },
        {
            "Task ID": "T003",
            "Task Name": "Portal Task B",
            "Description": "Execute bi-weekly inventory & SLA audit on the operations portal and attach the Ticket ID.",
            "Assigned Employee": "Employee C",
            "Employee Email": "employee.c@alloinnoware.com",
            "Frequency": "15-Day",
            "Interval Days": 15,
            "Proof Type": "Ticket ID",
            "Due Time": "18:00",
            "Working Days Only": False,
            "Grace Period": 15,
            "Manager Email": "manager@alloinnoware.com",
            "Leadership Email": "leadership@alloinnoware.com",
            "Active Status": True,
            "Recurrence Mode": "Fixed_Calendar",
        },
        {
            "Task ID": "T004",
            "Task Name": "Portal Task C",
            "Description": "Complete monthly financial & statutory filing verification in the enterprise portal and submit the Ticket ID.",
            "Assigned Employee": "Employee D",
            "Employee Email": "employee.d@alloinnoware.com",
            "Frequency": "30-Day",
            "Interval Days": 30,
            "Proof Type": "Ticket ID",
            "Due Time": "18:00",
            "Working Days Only": False,
            "Grace Period": 15,
            "Manager Email": "manager@alloinnoware.com",
            "Leadership Email": "leadership@alloinnoware.com",
            "Active Status": True,
            "Recurrence Mode": "Fixed_Calendar",
        },
    ]

    task_cycles = [
        {
            "Cycle ID": "T001-C001",
            "Task ID": "T001",
            "Cycle Number": 1,
            "Due Date": _iso(today_due),
            "Assigned Employee": "Employee A",
            "Employee Email": "employee.a@alloinnoware.com",
            "Status": "Pending",
            "Created Timestamp": _iso(base_now - timedelta(hours=6)),
            "Completion Timestamp": "",
            "Ticket ID": "",
            "Completion Proof": "",
            "Overdue Hours": 0.0,
            "Next Due Date": "",
            "Validation Status": "Pending Submission",
        },
        {
            "Cycle ID": "T002-C001",
            "Task ID": "T002",
            "Cycle Number": 1,
            "Due Date": _iso(due_7d),
            "Assigned Employee": "Employee B",
            "Employee Email": "employee.b@alloinnoware.com",
            "Status": "Pending",
            "Created Timestamp": _iso(base_now - timedelta(hours=6)),
            "Completion Timestamp": "",
            "Ticket ID": "",
            "Completion Proof": "",
            "Overdue Hours": 0.0,
            "Next Due Date": "",
            "Validation Status": "Pending Submission",
        },
        {
            "Cycle ID": "T003-C001",
            "Task ID": "T003",
            "Cycle Number": 1,
            "Due Date": _iso(due_15d),
            "Assigned Employee": "Employee C",
            "Employee Email": "employee.c@alloinnoware.com",
            "Status": "Pending",
            "Created Timestamp": _iso(base_now - timedelta(hours=6)),
            "Completion Timestamp": "",
            "Ticket ID": "",
            "Completion Proof": "",
            "Overdue Hours": 0.0,
            "Next Due Date": "",
            "Validation Status": "Pending Submission",
        },
        {
            "Cycle ID": "T004-C001",
            "Task ID": "T004",
            "Cycle Number": 1,
            "Due Date": _iso(due_30d),
            "Assigned Employee": "Employee D",
            "Employee Email": "employee.d@alloinnoware.com",
            "Status": "Pending",
            "Created Timestamp": _iso(base_now - timedelta(hours=6)),
            "Completion Timestamp": "",
            "Ticket ID": "",
            "Completion Proof": "",
            "Overdue Hours": 0.0,
            "Next Due Date": "",
            "Validation Status": "Pending Submission",
        },
    ]

    settings_sheet = {
        "EMPLOYEE_EMAIL_MAP": {
            "Employee A": "employee.a@alloinnoware.com",
            "Employee B": "employee.b@alloinnoware.com",
            "Employee C": "employee.c@alloinnoware.com",
            "Employee D": "employee.d@alloinnoware.com",
        },
        "MANAGER_EMAIL": "manager@alloinnoware.com",
        "LEADERSHIP_EMAIL": "leadership@alloinnoware.com",
        "WORKING_DAYS": ["Mon", "Tue", "Wed", "Thu", "Fri"],
        "HOLIDAYS": ["2026-01-26", "2026-08-15", "2026-10-02", "2026-12-25"],
        "TIMEZONE": "Asia/Kolkata",
        "DEFAULT_DUE_TIME": "18:00",
        "GRACE_PERIOD_MINUTES": 15,
        "MANAGER_ALERT_DELAY_MINUTES": 15,
        "MANAGER_ACK_SLA_MINUTES": 120,
        "LEADERSHIP_ESCALATION_SLA_MINUTES": 240,
        "REMINDER_FREQUENCY_MINUTES": 1440,
        "DEMO_MODE": settings.demo_mode,
        "DEMO_MANAGER_ALERT_DELAY_MINUTES": 1,
        "DEMO_MANAGER_ACK_SLA_MINUTES": 2,
        "DEMO_LEADERSHIP_ESCALATION_SLA_MINUTES": 4,
        "DEMO_REMINDER_FREQUENCY_MINUTES": 5,
        "AI_PROOF_VALIDATION_ENABLED": True,
        "AI_CONFIDENCE_REVIEW_THRESHOLD": 0.70,
        "TICKET_ID_REGEX": r"^(TKT|INC|REQ|OPS)-\d{4}-\d{3,6}$",
        "DASHBOARD_BASE_URL": "http://localhost:5173",
    }

    return {
        "Task_Master": task_master,
        "Task_Cycles": task_cycles,
        "Employee_Portal": [],
        "Completion_Log": [],
        "Manager_Dashboard": [],
        "Alert_Log": [],
        "Settings": settings_sheet,
        "Email_Outbox": [],
        "Audit_Log": [
            {
                "timestamp": _iso(base_now),
                "actor": "system",
                "action": "SEED_INITIALIZED",
                "details": "Initialized OpsPilot AI 7-sheet operational store with 4 recurring tasks (T001-T004).",
            }
        ],
        "meta": {
            "virtual_clock_offset_minutes": 0,
            "last_automation_run": None,
            "seeded_at": _iso(base_now),
        },
    }


class OperationalStore:
    """Thread-safe local operational store mimicking Google Sheets + Apps Script LockService."""

    def __init__(self, store_path: Path | None = None):
        self.store_path = store_path or (settings.data_dir / "sheets_store.json")
        self._lock = threading.RLock()
        if not self.store_path.exists():
            self.reset_to_seed()

    def _read(self) -> dict[str, Any]:
        with self.store_path.open("r", encoding="utf-8") as f:
            return json.load(f)

    def _write(self, data: dict[str, Any]) -> None:
        tmp_path = self.store_path.with_suffix(".tmp")
        with tmp_path.open("w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
        tmp_path.replace(self.store_path)

    def acquire_lock(self) -> threading.RLock:
        return self._lock

    def load(self) -> dict[str, Any]:
        with self._lock:
            return self._read()

    def save(self, data: dict[str, Any]) -> None:
        with self._lock:
            self._write(data)

    def reset_to_seed(self, now: datetime | None = None) -> dict[str, Any]:
        with self._lock:
            seed = build_initial_seed(now=now)
            self._write(seed)
            return seed

    def get_now(self, data: dict[str, Any] | None = None) -> datetime:
        """Current operational clock, supporting Demo Mode virtual time advancement."""
        state = data if data is not None else self.load()
        offset_minutes = int(state.get("meta", {}).get("virtual_clock_offset_minutes", 0))
        return (datetime.now(IST) + timedelta(minutes=offset_minutes)).replace(microsecond=0)


store = OperationalStore()
