from __future__ import annotations

import re
from typing import Optional

from app.schemas import ProofValidationRequest, ProofValidationResult
from app.services.gemini_service import generate_gemini_json, is_gemini_configured
from app.services.ocr_service import extract_text_from_image


DEFAULT_TICKET_REGEX = r"^(TKT|INC|REQ|OPS)-\d{4}-\d{3,6}$"


async def validate_proof(
    req: ProofValidationRequest,
    ticket_regex: str = DEFAULT_TICKET_REGEX,
) -> ProofValidationResult:
    """
    Validate employee completion proof using OCR + Gemini API (when configured)
    and deterministic structural checks.

    AI assists validation only; it never marks tasks completed independently and
    never claims an external portal ticket exists without an authorized portal API.
    """
    ocr_text = (req.extracted_ocr_text or "").strip()
    ocr_engine = "provided_text" if ocr_text else "none"
    image_valid = False

    if req.image_base64:
        ocr_info = extract_text_from_image(image_base64=req.image_base64)
        image_valid = bool(ocr_info.get("image_valid", False))
        ocr_engine = ocr_info.get("ocr_engine", "none")
        if ocr_info.get("extracted_text"):
            ocr_text = (ocr_text + "\n" + ocr_info["extracted_text"]).strip()

    proof_type = req.required_proof_type.strip()
    submission = (req.employee_submission or "").strip()
    ticket_id = (req.ticket_id or "").strip().upper()
    proof_ref = (req.proof_reference or "").strip()

    missing: list[str] = []
    ticket_format_valid: Optional[bool] = None

    # Deterministic validation rules
    if proof_type.lower() == "ticket id":
        if not ticket_id:
            missing.append("Ticket ID is required for portal-based tasks.")
            ticket_format_valid = False
        else:
            ticket_format_valid = bool(re.match(ticket_regex, ticket_id))
            if not ticket_format_valid:
                missing.append(
                    f"Ticket ID '{ticket_id}' does not match expected format (e.g., TKT-2026-1042)."
                )
    elif "whatsapp" in proof_type.lower():
        if not submission and not ocr_text:
            missing.append("Daily operational update summary is required.")
        elif len(submission) < 12 and len(ocr_text) < 12:
            missing.append("Operational update is too brief; include concrete task status/details.")
        if not req.image_base64 and not proof_ref:
            missing.append("WhatsApp screenshot upload or approved proof reference is required.")
    else:
        if not submission and not proof_ref and not req.image_base64:
            missing.append("Supporting proof document, reference, or summary is required.")

    # Optional Gemini API intelligent validation
    if is_gemini_configured():
        system_instruction = (
            "You are OpsPilot AI Proof Validator for Allo Innoware. "
            "Evaluate whether the employee's submission satisfies the recurring task proof requirements. "
            "Never fabricate external portal verification. Respond ONLY with JSON containing keys: "
            "validation_status ('Valid' | 'Invalid' | 'Needs Human Review'), "
            "confidence_score (float 0..1), missing_information (array of strings), "
            "explanation (string), suggested_action (string)."
        )
        prompt = (
            f"Task Name: {req.task_name or 'N/A'}\n"
            f"Task Description: {req.task_description}\n"
            f"Required Proof Type: {proof_type}\n"
            f"Ticket ID: {ticket_id or 'None'}\n"
            f"Proof Reference: {proof_ref or 'None'}\n"
            f"Employee Update / Comments: {submission or 'None'}\n"
            f"OCR Extracted Text: {ocr_text or 'None'}\n"
            f"Deterministic Pre-Checks Missing Items: {missing}"
        )
        ai_resp = await generate_gemini_json(
            system_instruction=system_instruction,
            user_prompt=prompt,
            image_base64=req.image_base64,
        )
        if isinstance(ai_resp, dict) and ai_resp.get("validation_status") in (
            "Valid",
            "Invalid",
            "Needs Human Review",
        ):
            combined_missing = list(dict.fromkeys(missing + (ai_resp.get("missing_information") or [])))
            status = ai_resp["validation_status"]
            if missing and status == "Valid":
                status = "Invalid" if ticket_format_valid is False else "Needs Human Review"
            return ProofValidationResult(
                validation_status=status,
                confidence_score=float(min(1.0, max(0.0, ai_resp.get("confidence_score", 0.75)))),
                missing_information=combined_missing,
                explanation=str(ai_resp.get("explanation", "Validated via Gemini AI + deterministic rules.")),
                suggested_action=str(ai_resp.get("suggested_action", "Proceed according to validation status.")),
                extracted_text=ocr_text,
                ocr_engine=ocr_engine,
                validation_engine="gemini_and_deterministic",
                ticket_format_valid=ticket_format_valid,
            )

    # Deterministic fallback when Gemini API key is not configured
    if proof_type.lower() == "ticket id":
        if ticket_format_valid:
            return ProofValidationResult(
                validation_status="Valid",
                confidence_score=0.92,
                missing_information=[],
                explanation=(
                    f"Ticket ID '{ticket_id}' matches the required format pattern. "
                    "Note: External portal API verification is not connected; format & submission rules passed."
                ),
                suggested_action="Accept completion and close current cycle.",
                extracted_text=ocr_text,
                ocr_engine=ocr_engine,
                validation_engine="deterministic_rules",
                ticket_format_valid=True,
            )
        return ProofValidationResult(
            validation_status="Invalid",
            confidence_score=0.95,
            missing_information=missing,
            explanation="Ticket ID is missing or does not match the authorized portal format.",
            suggested_action="Ask employee to enter a valid Ticket ID (e.g., TKT-2026-1042).",
            extracted_text=ocr_text,
            ocr_engine=ocr_engine,
            validation_engine="deterministic_rules",
            ticket_format_valid=False,
        )

    # WhatsApp Proof or Document Proof deterministic assessment
    if missing:
        return ProofValidationResult(
            validation_status="Invalid",
            confidence_score=0.88,
            missing_information=missing,
            explanation="Required WhatsApp proof elements or operational update text are missing.",
            suggested_action="Upload the WhatsApp group screenshot (or proof reference) and enter a clear daily update.",
            extracted_text=ocr_text,
            ocr_engine=ocr_engine,
            validation_engine="deterministic_rules",
            ticket_format_valid=ticket_format_valid,
        )

    has_ops_relevance = any(
        kw in (submission + " " + ocr_text).lower()
        for kw in ("update", "status", "completed", "pending", "ops", "operation", "dispatch", "ticket", "shift", "report", "daily", "whatsapp")
    )

    if req.image_base64 and not image_valid:
        return ProofValidationResult(
            validation_status="Invalid",
            confidence_score=0.91,
            missing_information=["Uploaded screenshot could not be decoded as a valid image."],
            explanation="The uploaded file is not a readable PNG/JPEG image.",
            suggested_action="Upload a valid PNG or JPEG screenshot.",
            extracted_text=ocr_text,
            ocr_engine=ocr_engine,
            validation_engine="deterministic_rules",
        )

    if (ocr_text or len(submission) >= 20) and has_ops_relevance:
        conf = 0.89 if ocr_text else 0.78
        return ProofValidationResult(
            validation_status="Valid",
            confidence_score=conf,
            missing_information=[],
            explanation=(
                "WhatsApp proof screenshot/reference and operational update passed deterministic checks"
                + (" with OCR text corroboration." if ocr_text else " (OCR binary unavailable; validated submission & image integrity).")
            ),
            suggested_action="Record completion; manager may spot-check proof URL in Completion_Log.",
            extracted_text=ocr_text,
            ocr_engine=ocr_engine,
            validation_engine="deterministic_rules",
        )

    return ProofValidationResult(
        validation_status="Needs Human Review",
        confidence_score=0.62,
        missing_information=["Operational keywords or OCR text could not be conclusively verified without Gemini/Tesseract."],
        explanation="Submission includes required attachments/notes, but automated text relevance confidence is below threshold.",
        suggested_action="Flag for manager spot review while recording employee submission.",
        extracted_text=ocr_text,
        ocr_engine=ocr_engine,
        validation_engine="deterministic_rules",
    )
