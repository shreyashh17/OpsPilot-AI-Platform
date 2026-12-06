from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


UserRole = Literal["employee", "manager", "leadership"]
RecurrenceMode = Literal["Completion_Based", "Fixed_Calendar"]
ProofType = Literal["Ticket ID", "WhatsApp Proof", "Document Proof"]
ValidationOutcome = Literal["Valid", "Invalid", "Needs Human Review"]


class LoginRequest(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    user_id: str
    name: str
    email: str
    role: UserRole
    department: str = "Operations"


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class TaskMasterCreate(BaseModel):
    task_name: str = Field(..., min_length=2, max_length=140)
    description: str = Field(..., min_length=3, max_length=1000)
    assigned_employee: str
    employee_email: str
    frequency: str
    interval_days: int = Field(..., ge=1, le=365)
    proof_type: ProofType = "Ticket ID"
    due_time: str = "18:00"
    working_days_only: bool = False
    grace_period_minutes: int = Field(15, ge=0, le=1440)
    manager_email: str = "manager@alloinnoware.com"
    leadership_email: str = "leadership@alloinnoware.com"
    active_status: bool = True
    recurrence_mode: RecurrenceMode = "Completion_Based"


class TaskMasterUpdate(BaseModel):
    task_name: Optional[str] = None
    description: Optional[str] = None
    assigned_employee: Optional[str] = None
    employee_email: Optional[str] = None
    frequency: Optional[str] = None
    interval_days: Optional[int] = Field(None, ge=1, le=365)
    proof_type: Optional[ProofType] = None
    due_time: Optional[str] = None
    working_days_only: Optional[bool] = None
    grace_period_minutes: Optional[int] = Field(None, ge=0, le=1440)
    manager_email: Optional[str] = None
    leadership_email: Optional[str] = None
    active_status: Optional[bool] = None
    recurrence_mode: Optional[RecurrenceMode] = None


class CompletionSubmitRequest(BaseModel):
    cycle_id: str
    ticket_id: Optional[str] = None
    daily_update: Optional[str] = None
    proof_reference: Optional[str] = None
    proof_url: Optional[str] = None
    comments: Optional[str] = None
    screenshot_base64: Optional[str] = None
    screenshot_filename: Optional[str] = None


class ProofValidationRequest(BaseModel):
    task_id: Optional[str] = None
    task_name: Optional[str] = None
    task_description: str
    required_proof_type: str
    employee_submission: str = ""
    ticket_id: Optional[str] = None
    extracted_ocr_text: Optional[str] = None
    proof_reference: Optional[str] = None
    image_base64: Optional[str] = None


class ProofValidationResult(BaseModel):
    validation_status: ValidationOutcome
    confidence_score: float = Field(..., ge=0.0, le=1.0)
    missing_information: list[str] = Field(default_factory=list)
    explanation: str
    suggested_action: str
    extracted_text: str = ""
    ocr_engine: str = "none"
    validation_engine: str = "deterministic_rules"
    ticket_format_valid: Optional[bool] = None
    note: str = "AI assists validation only; deterministic backend rules and authorized employee submission control final completion."


class ManagerAckRequest(BaseModel):
    alert_id: str
    comment: str = Field(..., min_length=2, max_length=1000)
    corrective_action: str = Field(..., min_length=2, max_length=1000)
    action_status: Literal["Under Review", "Action Initiated", "Follow-up Scheduled"] = "Under Review"


class ManagerNudgeRequest(BaseModel):
    cycle_id: str
    subject: Optional[str] = None
    custom_message: str = Field(..., min_length=3, max_length=1500)
    urgency: Literal["Reminder", "Overdue Warning", "Final Escalation Notice"] = "Overdue Warning"


class RiskPredictionRequest(BaseModel):
    employee_id: str
    task_frequency_days: int = Field(..., ge=1)
    historical_delay_count: int = Field(..., ge=0)
    avg_completion_duration_hours: float = Field(..., ge=0.0)
    previous_overdue_tasks: int = Field(..., ge=0)
    day_of_week: int = Field(..., ge=0, le=6)
    remaining_hours_before_deadline: float
    unresolved_cycle_count: int = Field(..., ge=0)


class RiskPredictionResponse(BaseModel):
    risk_level: Literal["Low", "Medium", "High"]
    risk_probability: float
    probabilities: dict[str, float]
    model_used: str
    is_synthetic_demo_model: bool
    suggested_preventive_action: str
    feature_contributions: dict[str, Any] = Field(default_factory=dict)


class AssistantQueryRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=1000)


class SettingsUpdateRequest(BaseModel):
    updates: dict[str, Any]


class DemoAdvanceRequest(BaseModel):
    minutes: int = Field(..., ge=1, le=60 * 24 * 60)
