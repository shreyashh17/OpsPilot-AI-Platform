# Setup & Deployment Guide — OpsPilot AI

## 1. Local Development Setup (Mock / Demo Mode)

### Prerequisites
- Python 3.10+ (tested on Python 3.13.5)
- Node.js 18+ and npm (tested on Node v22.16.0)
- Optional: Tesseract OCR binary in PATH (or `TESSERACT_CMD`) for optical OCR on arbitrary images
- Optional: Google Gemini API key (`GEMINI_API_KEY`) for live LLM validation and narrative summaries

### Step 1: Configure Environment
Copy `.env.example` to `.env` in the repository root:
```bash
cp .env.example .env
```
In local demo mode, you can leave `GEMINI_API_KEY` blank. The backend automatically uses deterministic validation, Pillow PNG metadata/Tesseract OCR, Scikit-learn risk models, and grounded database summaries.

### Step 2: Generate Sample Data & Google Sheets Templates
```bash
python sample-data/generate_sample_data.py
```
This creates CSVs for all 7 sheets (`sample-data/sheets_csv/`), `OpsPilot_AI_Google_Sheets_Template.xlsx`, `OpsPilot_AI_Google_Sheets_Template.json`, `synthetic_task_history.csv`, and `sample_whatsapp_proof.png`.

### Step 3: Start FastAPI Backend
```bash
cd ai-service
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Verify health at `http://localhost:8000/health` and Swagger docs at `http://localhost:8000/docs`.

### Step 4: Start React Frontend
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

The frontend uses the local FastAPI backend during development. Production builds load
`VITE_API_BASE_URL` from the repository-root `.env.production`, which points to the
deployed Render backend. If the backend URL changes, update that value or configure
`VITE_API_BASE_URL` in the frontend hosting provider.

---

## 2. Production Google Workspace Deployment (Google Sheets + Apps Script + Drive + Gmail)

### Step 1: Create the Google Spreadsheet
1. Create a new Google Sheet named **OpsPilot AI — Operations Database**.
2. Optionally import `sample-data/OpsPilot_AI_Google_Sheets_Template.xlsx` (File -> Import -> Replace spreadsheet), or let `initializeSheets()` create and format all 7 sheets automatically.

### Step 2: Deploy Google Apps Script (`apps-script/`)
1. Open **Extensions -> Apps Script** inside your Google Sheet (or push via `clasp`).
2. Copy all files from `apps-script/` (`appsscript.json`, `Config.gs`, `Initialize.gs`, `Recurrence.gs`, `Completion.gs`, `AIValidation.gs`, `Notifications.gs`, `Escalation.gs`, `Dashboards.gs`, `WebApp.gs`, `Tests.gs`).
3. Configure **Project Settings -> Script Properties** (never hardcode secrets in `.gs` files):
   - `SPREADSHEET_ID`: Your Google Sheet ID
   - `PROOF_DRIVE_FOLDER_ID`: Target Google Drive folder ID for uploaded proof screenshots
   - `GEMINI_API_KEY`: Your Gemini API key (optional if using FastAPI `AI_SERVICE_URL`)
   - `AI_SERVICE_URL`: Public HTTPS URL of deployed FastAPI `ai-service` (e.g., Cloud Run / Render / Railway)
   - `APPS_SCRIPT_SHARED_SECRET`: Strong random secret for WebApp authentication
   - `ACK_SIGNING_SECRET`: Strong random HMAC secret for manager acknowledgement links
4. Run `initializeSheets()` once in the Apps Script editor and authorize Sheets, Drive, Mail, and External Request scopes.
5. Run `installTriggers()` once to register time-driven triggers for `generateTaskCycles`, `refreshEmployeePortal`, `checkOverdueTasks`, and `generateDailyReport`.
6. Deploy as **Web App** (`Execute as: Me`, `Who has access: Anyone` with `APPS_SCRIPT_SHARED_SECRET` enforced in `WebApp.gs`).
