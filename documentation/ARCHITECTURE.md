# System Architecture — OpsPilot AI

## 1. High-Level Architecture

OpsPilot AI separates presentation, operational state/automation, and AI/ML intelligence into three clean layers:

1. **Frontend (`frontend/`)**: React 18, Vite, Tailwind CSS, Recharts, React Router v6.
   - Role-aware layouts (`Employee`, `Manager`, `Leadership/Admin`).
   - Communicates exclusively with authenticated FastAPI endpoints (`/api/*`) using JWT bearer tokens.
2. **Operational & Automation Engine (`apps-script/` for Google Workspace; mirrored in `ai-service/app/ops_engine.py` for local mode)**:
   - **7-Tab Google Spreadsheet Database**:
     - `Task_Master`: Master recurring task definitions (`T001`–`T004`+).
     - `Task_Cycles`: Individual occurrences (`T001-C001`, `T002-C002`, etc.), due timestamps, status, overdue hours, validation status.
     - `Employee_Portal`: Derived operating view of employee tasks and submission statuses.
     - `Completion_Log`: Append-only immutable audit record of every submission (`Completion ID`, timestamp, Ticket ID, proof URL, AI validation result).
     - `Manager_Dashboard`: Employee-wise pending, completed, overdue, completion %, acknowledgement status, and escalation counts.
     - `Alert_Log`: Every notification and escalation keyed by unique `Alert Key` (`{CycleID}_MANAGER_FIRST_ALERT`, `{CycleID}_MANAGER_ACK_OVERDUE_ESCALATION`, `{CycleID}_LEADERSHIP_ESCALATION`, `{CycleID}_CONSOLIDATED_REMINDER_{bucket}`).
     - `Settings`: Working days, holidays, timezone (`Asia/Kolkata`), SLA timers, Demo Mode flags, email mappings, regex rules.
3. **AI / ML Service (`ai-service/app/services/`)**:
   - `ocr_service.py`: `pytesseract` (when Tesseract binary is available) + Pillow PNG metadata inspection.
   - `proof_validator.py` & `gemini_service.py`: Gemini API (`gemini-2.5-flash`) + deterministic Ticket ID/WhatsApp proof rules.
   - `ml_risk_service.py`: Scikit-learn `LogisticRegression` and `RandomForestClassifier` trained on `sample-data/synthetic_task_history.csv`, with rule-based fallback.
   - `assistant_service.py` & `report_service.py`: Database-grounded operational Q&A and daily manager reports.

---

## 2. Security & Reliability Design

- **Server-Side RBAC & Ownership**: JWT claims are re-verified against the server directory (`auth.py`). Employees can only query and submit cycles where `Employee Email` matches their authenticated identity.
- **Manager Acknowledgement Separation**: Recording a manager acknowledgement updates `Alert_Log` only; it never closes `Task_Cycles` or writes to `Completion_Log`.
- **Signed Acknowledgement Links**: Email acknowledgement links carry an HMAC/JWT `ack_token` bound to `alert_id` and `manager_email`.
- **Concurrency & Idempotency**:
  - Google Apps Script uses `LockService.getScriptLock()` (`waitLock(30000)`).
  - Local Python engine uses `threading.RLock()` around atomic load-modify-save cycles.
  - Duplicate completions return HTTP `409 Conflict`; duplicate alerts are prevented by checking unique `Alert Key` before insertion and email dispatch.

---

## 3. WhatsApp Workflow Boundary

OpsPilot AI intentionally **does not** claim to scrape or monitor private WhatsApp group chats directly. Instead:
1. The employee posts their daily update in the designated WhatsApp Operations group.
2. The employee uploads the screenshot (or proof reference) and summary in OpsPilot AI.
3. OCR + Gemini API assist validation.
4. For future production automation, an official **WhatsApp Business Platform Cloud API** webhook can feed verified message payloads into `POST /api/ops/completions/submit`.
