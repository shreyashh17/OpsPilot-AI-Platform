# SLA & Escalation Policy — OpsPilot AI

All timing thresholds are stored in the `Settings` sheet (`Settings` tab in Google Sheets / `Settings` object in FastAPI) and can be updated by Leadership/Admin without modifying code.

## 1. Timing Configuration

| Rule | Production Default | Demo Mode Default | Setting Key |
| :--- | :--- | :--- | :--- |
| Deadline Time | `18:00` IST | `18:00` IST | `DEFAULT_DUE_TIME` |
| Grace Period | `15 minutes` | `15 minutes` | `GRACE_PERIOD_MINUTES` |
| Manager First Alert | `15 minutes` after deadline | `1 minute` after deadline | `MANAGER_ALERT_DELAY_MINUTES` |
| Manager Acknowledgement SLA | `2 hours` (`120 minutes`) after first alert | `2 minutes` | `MANAGER_ACK_SLA_MINUTES` |
| Leadership Escalation SLA | `4 hours` (`240 minutes`) after deadline | `4 minutes` | `LEADERSHIP_ESCALATION_SLA_MINUTES` |
| Consolidated Reminder Cadence | `24 hours` (`1440 minutes`) while unresolved | `5 minutes` | `REMINDER_FREQUENCY_MINUTES` |

---

## 2. Escalation State Transitions

1. **Deadline + Manager Alert Delay**:
   - Cycle transitions from `Pending` to `Overdue`.
   - Generates unique Alert Key `{CycleID}_MANAGER_FIRST_ALERT`.
   - Dispatches email to `Manager Email` containing employee name, task name, cycle ID, due date, delay duration, submitted proof/Ticket ID, acknowledgement status, signed dashboard link, and required next action.
2. **Manager Acknowledgement SLA Breach** (`Alert Timestamp + 2 hours`):
   - If `Acknowledgement Status == "Pending"`, triggers `{CycleID}_MANAGER_ACK_OVERDUE_ESCALATION` to `Leadership Email` and `Manager Email`.
3. **Task Unresolved SLA Breach** (`Due Date + 4 hours`):
   - Triggers `{CycleID}_LEADERSHIP_ESCALATION` to `Leadership Email` and `Manager Email`, elevating the cycle to the Leadership Escalation Dashboard.
4. **Consolidated 24-Hour Reminders**:
   - Every `24 hours` past leadership escalation while `Status != "Completed"`, sends `{CycleID}_CONSOLIDATED_REMINDER_{bucket}`.
   - Automatically halts as soon as an authorized employee completion marks the cycle `Completed` and sets `Resolution Status = "Resolved"`.

---

## 3. Governance Rules

- **Manager Acknowledgement ≠ Task Completion**: Managers can acknowledge alerts, log comments, record corrective actions, and set `Action Status = "Under Review"`. Only an authorized submission from the assigned employee can close a cycle.
- **No Duplicate Notifications**: Every alert checks `Alert_Log` for an identical `Alert Key` inside a script/thread lock before inserting or sending mail.
