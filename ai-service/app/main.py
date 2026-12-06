from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import ai_router, auth_router, demo_router, ops_router
from app.services.ml_risk_service import ml_risk_service
from app.store import store


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensure operational store & prototype ML model are initialized at startup
    store.load()
    ml_risk_service.get_model_info()
    yield


app = FastAPI(
    title="OpsPilot AI – Intelligent Recurring Task & Escalation Management System",
    description=(
        "Allo Innoware AI Operations / Founder's Office Backend: "
        "RBAC Operational Engine, Gemini Proof Validation, OCR, Scikit-learn Overdue-Risk Prediction, "
        "AI Operations Assistant, and SLA Escalation Automation."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "*",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(ops_router.router)
app.include_router(ai_router.router)
app.include_router(demo_router.router)


@app.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "service": "OpsPilot AI Backend",
        "data_backend": settings.data_backend,
        "demo_mode": settings.demo_mode,
    }
