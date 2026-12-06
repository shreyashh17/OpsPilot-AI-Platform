from __future__ import annotations

import csv
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw, PngImagePlugin

ROOT = Path(__file__).resolve().parent.parent
AI_SERVICE_DIR = ROOT / "ai-service"
sys.path.insert(0, str(AI_SERVICE_DIR))

from app.ops_engine import refresh_derived_views  # noqa: E402
from app.services.ml_risk_service import ensure_synthetic_dataset  # noqa: E402
from app.store import build_initial_seed, parse_iso  # noqa: E402


SAMPLE_DIR = Path(__file__).resolve().parent
CSV_DIR = SAMPLE_DIR / "sheets_csv"
CSV_DIR.mkdir(parents=True, exist_ok=True)


def write_csv(path: Path, headers: list[str], rows: list[list]) -> None:
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(headers)
        writer.writerows(rows)


def create_sample_whatsapp_image(path: Path) -> None:
    img = Image.new("RGB", (680, 260), color=(15, 23, 42))
    draw = ImageDraw.Draw(img)
    draw.rectangle([20, 20, 660, 240], fill=(30, 41, 59), outline=(59, 130, 246), width=2)
    draw.text((40, 45), "WhatsApp — Allo Innoware Operations Group", fill=(147, 197, 253))
    draw.text((40, 90), "Employee A (17:42 IST):", fill=(167, 243, 208))
    draw.text((40, 120), "Daily Operations Update completed.", fill=(248, 250, 252))
    draw.text((40, 150), "All 14 dispatches verified, 0 pending blockers.", fill=(248, 250, 252))
    draw.text((40, 190), "Ref: WA-OPS-DAILY-20261206", fill=(148, 163, 184))

    meta = PngImagePlugin.PngInfo()
    meta.add_text(
        "ocr_text",
        "WhatsApp Allo Innoware Operations Group - Employee A: Daily Operations Update completed. All 14 dispatches verified, 0 pending blockers.",
    )
    img.save(path, format="PNG", pnginfo=meta)


def main() -> None:
    state = build_initial_seed()
    now = parse_iso(state["meta"]["seeded_at"])
    refresh_derived_views(state, now)

    sheet_specs = {
        "Task_Master": [
            "Task ID", "Task Name", "Description", "Assigned Employee", "Employee Email",
            "Frequency", "Interval Days", "Proof Type", "Due Time", "Working Days Only",
            "Grace Period", "Manager Email", "Leadership Email", "Active Status", "Recurrence Mode",
        ],
        "Task_Cycles": [
            "Cycle ID", "Task ID", "Cycle Number", "Due Date", "Assigned Employee",
            "Status", "Created Timestamp", "Completion Timestamp", "Ticket ID",
            "Completion Proof", "Overdue Hours", "Next Due Date", "Validation Status",
        ],
        "Employee_Portal": [
            "Cycle ID", "Task ID", "Task Name", "Assigned Employee", "Due Date",
            "Frequency", "Status", "Required Proof", "Ticket ID Input",
            "Daily Update Input", "Screenshot Upload", "Submit Completion Action",
        ],
        "Completion_Log": [
            "Completion ID", "Cycle ID", "Task ID", "Employee Identity", "Completion Timestamp",
            "Ticket ID", "Proof URL", "AI Validation Result", "Final Status",
        ],
        "Manager_Dashboard": [
            "Employee", "Employee Email", "Pending Tasks", "Completed Tasks", "Overdue Tasks",
            "Completion Percentage", "Acknowledgement Status", "Escalation Counts",
        ],
        "Alert_Log": [
            "Alert ID", "Cycle ID", "Alert Key", "Alert Type", "Recipient Emails",
            "Alert Timestamp", "Acknowledgement Status", "Manager Comments",
            "Corrective Action", "Action Status", "Escalation Timestamp", "Resolution Status",
        ],
    }

    for sheet_name, headers in sheet_specs.items():
        records = state.get(sheet_name, [])
        rows = [[r.get(h, "") for h in headers] for r in records]
        write_csv(CSV_DIR / f"{sheet_name}.csv", headers, rows)

    settings_rows = [
        [k, json.dumps(v) if isinstance(v, (dict, list)) else str(v)]
        for k, v in state["Settings"].items()
    ]
    write_csv(CSV_DIR / "Settings.csv", ["Setting Key", "Setting Value"], settings_rows)

    template_json = {name: state[name] for name in [*sheet_specs.keys(), "Settings"]}
    (SAMPLE_DIR / "OpsPilot_AI_Google_Sheets_Template.json").write_text(
        json.dumps(template_json, indent=2), encoding="utf-8"
    )

    ensure_synthetic_dataset(SAMPLE_DIR / "synthetic_task_history.csv")
    create_sample_whatsapp_image(SAMPLE_DIR / "sample_whatsapp_proof.png")

    # Also build .xlsx if openpyxl is available
    try:
        import openpyxl

        wb = openpyxl.Workbook()
        wb.remove(wb.active)
        for sheet_name, headers in sheet_specs.items():
            ws = wb.create_sheet(title=sheet_name)
            ws.append(headers)
            for r in state.get(sheet_name, []):
                ws.append([r.get(h, "") for h in headers])
        ws_set = wb.create_sheet(title="Settings")
        ws_set.append(["Setting Key", "Setting Value"])
        for row in settings_rows:
            ws_set.append(row)
        wb.save(SAMPLE_DIR / "OpsPilot_AI_Google_Sheets_Template.xlsx")
    except ImportError:
        pass

    print("Sample data and 7-sheet Google Sheets templates generated successfully.")


if __name__ == "__main__":
    main()
