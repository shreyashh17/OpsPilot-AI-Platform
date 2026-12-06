from __future__ import annotations

import base64
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, UploadFile

from app.auth import get_current_user, require_roles
from app.schemas import (
    AssistantQueryRequest,
    ProofValidationRequest,
    ProofValidationResult,
    RiskPredictionRequest,
    RiskPredictionResponse,
    UserOut,
)
from app.services.assistant_service import answer_ops_question
from app.services.gemini_service import is_gemini_configured
from app.services.ml_risk_service import ml_risk_service
from app.services.ocr_service import extract_text_from_image
from app.services.proof_validator import validate_proof
from app.services.report_service import generate_daily_manager_report
from app.store import store


router = APIRouter(prefix="/api/ai", tags=["AI & ML Services"])


@router.get("/status")
async def ai_service_status(user: UserOut = Depends(get_current_user)):
    return {
        "gemini_configured": is_gemini_configured(),
        "ml_model": ml_risk_service.get_model_info(),
    }


@router.post("/validate-proof", response_model=ProofValidationResult)
async def validate_proof_endpoint(
    payload: ProofValidationRequest,
    user: UserOut = Depends(get_current_user),
) -> ProofValidationResult:
    state = store.load()
    ticket_regex = str(state["Settings"].get("TICKET_ID_REGEX", r"^(TKT|INC|REQ|OPS)-\d{4}-\d{3,6}$"))
    return await validate_proof(payload, ticket_regex=ticket_regex)


@router.post("/ocr-extract")
async def ocr_extract_upload(
    file: UploadFile = File(...),
    user: UserOut = Depends(get_current_user),
):
    raw = await file.read()
    info = extract_text_from_image(image_bytes=raw)
    b64 = base64.b64encode(raw).decode("utf-8")
    return {**info, "filename": file.filename, "base64_preview": f"data:{file.content_type or 'image/png'};base64,{b64}"}


@router.post("/validate-proof-upload", response_model=ProofValidationResult)
async def validate_proof_multipart(
    task_description: str = Form(...),
    required_proof_type: str = Form(...),
    employee_submission: str = Form(""),
    ticket_id: Optional[str] = Form(None),
    proof_reference: Optional[str] = Form(None),
    file: Optional[UploadFile] = File(None),
    user: UserOut = Depends(get_current_user),
) -> ProofValidationResult:
    image_b64 = None
    if file is not None:
        raw = await file.read()
        image_b64 = base64.b64encode(raw).decode("utf-8")

    state = store.load()
    ticket_regex = str(state["Settings"].get("TICKET_ID_REGEX", r"^(TKT|INC|REQ|OPS)-\d{4}-\d{3,6}$"))
    req = ProofValidationRequest(
        task_description=task_description,
        required_proof_type=required_proof_type,
        employee_submission=employee_submission,
        ticket_id=ticket_id,
        proof_reference=proof_reference,
        image_base64=image_b64,
    )
    return await validate_proof(req, ticket_regex=ticket_regex)


@router.post("/ml/predict-risk", response_model=RiskPredictionResponse)
async def predict_overdue_risk(
    payload: RiskPredictionRequest,
    model_choice: Literal["best", "logistic_regression", "random_forest", "rule_based"] = "best",
    user: UserOut = Depends(get_current_user),
) -> RiskPredictionResponse:
    return ml_risk_service.predict(payload, model_choice=model_choice)


@router.post("/ml/train")
async def train_ml_models(
    user: UserOut = Depends(require_roles(["manager", "leadership"])),
):
    return ml_risk_service.train_models()


@router.get("/ml/metrics")
async def get_ml_metrics(user: UserOut = Depends(get_current_user)):
    return ml_risk_service.get_model_info()


@router.post("/assistant")
async def query_ops_assistant(
    payload: AssistantQueryRequest,
    user: UserOut = Depends(require_roles(["manager", "leadership"])),
):
    return await answer_ops_question(payload.question)


@router.get("/daily-report")
async def get_daily_report(
    user: UserOut = Depends(require_roles(["manager", "leadership"])),
):
    return await generate_daily_manager_report()
