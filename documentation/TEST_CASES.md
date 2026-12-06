# Demonstration & Verification Test Cases — OpsPilot AI

All 8 required demonstration scenarios are automated in `ai-service/tests/test_demo_scenarios.py` and also executable interactively via `POST /api/demo/run-all-scenarios` (or the **Verify All 8 Scenarios** button in the Manager/Leadership Dashboard).

## Automated Pytest Suite Execution
```bash
cd ai-service
pytest -v
```

## The 8 Required Demonstration Scenarios

| # | Scenario | Action Executed | Expected & Verified Outcome |
| :--- | :--- | :--- | :--- |
| **1** | Complete 7-day task & auto-generate next cycle | Employee B submits `T002-C001` (Portal Task A, 7-day `Completion_Based`) with Ticket ID `TKT-2026-1042`. | `T002-C001` closes as `Completed`, `Next Due Date` is set to completion + 7 days, and `T002-C002` is generated automatically. |
| **2** | Submit Ticket ID once & block duplicate completion | Attempt to submit `T002-C001` a second time from the employee dashboard. | Second submission rejected with HTTP `409 Conflict`; `Completion_Log` contains exactly 1 record for `T002-C001`. |
| **3** | Submit WhatsApp proof for daily task | Employee A submits `T001-C001` (Daily Operations Update) with operational text, proof reference, and `sample_whatsapp_proof.png`. | OCR inspects image metadata/text, proof validator returns `Valid`, proof file saved, `T001-C001` completed, `T001-C002` generated. |
| **4** | Miss deadline -> Manager email generated | `T003-C001` and `T004-C001` pass deadline + Demo Mode 1-min manager alert delay; `run_monitoring_cycle()` runs. | `T003-C001_MANAGER_FIRST_ALERT` and `T004-C001_MANAGER_FIRST_ALERT` created in `Alert_Log` and emails logged in `Email_Outbox`. |
| **5** | Acknowledge manager alert | Manager authenticates and acknowledges `T003-C001` alert with comment, corrective action, and `Under Review`. | `Acknowledgement Status` becomes `Acknowledged` with timestamp & manager identity; `T003-C001` remains `Overdue` (NOT closed). |
| **6** | Leave task unresolved -> Leadership escalation | Virtual clock advances past 4-min demo leadership escalation SLA; `run_monitoring_cycle()` runs. | `T003-C001_LEADERSHIP_ESCALATION` and `T004-C001_LEADERSHIP_ESCALATION` triggered and visible in Leadership Dashboard. |
| **7** | Fail to acknowledge within 2h (2m demo) -> Leadership notified | `T004-C001` manager alert remains unacknowledged past SLA. | `T004-C001_MANAGER_ACK_OVERDUE_ESCALATION` is triggered; acknowledged `T003-C001` does NOT trigger ack-overdue escalation. |
| **8** | Repeated automation runs -> Zero duplicates | Run `run_monitoring_cycle()` 4 consecutive times without changing state. | Zero duplicate `Task_Cycles`, zero duplicate `Completion_Log` rows, zero duplicate `Alert_Log` rows, zero duplicate emails. |

## Additional Security & ML Tests (`test_security_and_ml.py`)
- Verifies Employee A cannot view or submit Employee B's task (`403 Forbidden`).
- Verifies Employees cannot access Manager Dashboard, Leadership Escalations, or Settings (`403 Forbidden`).
- Verifies Managers cannot overwrite global Leadership Settings (`403 Forbidden`).
- Trains & evaluates Scikit-learn `LogisticRegression` and `RandomForestClassifier` plus `RuleBasedRiskScorer`.
