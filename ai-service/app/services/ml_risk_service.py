from __future__ import annotations

import csv
from pathlib import Path
from typing import Any, Literal
import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from app.config import settings
from app.schemas import RiskPredictionRequest, RiskPredictionResponse


MIN_TRAINING_SAMPLES = 30
SYNTHETIC_CSV_PATH = settings.sample_data_dir / "synthetic_task_history.csv"
MODEL_ARTIFACT_PATH = settings.models_dir / "overdue_risk_model.joblib"

FEATURE_COLUMNS = [
    "employee_id",
    "task_frequency_days",
    "historical_delay_count",
    "avg_completion_duration_hours",
    "previous_overdue_tasks",
    "day_of_week",
    "remaining_hours_before_deadline",
    "unresolved_cycle_count",
]


def ensure_synthetic_dataset(csv_path: Path = SYNTHETIC_CSV_PATH) -> Path:
    """
    Create a clearly labeled synthetic historical dataset for ML overdue-risk demonstration
    if it does not already exist. Never represented as real employee performance.
    """
    if csv_path.exists():
        return csv_path

    csv_path.parent.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(42)
    employees = ["EMP-A", "EMP-B", "EMP-C", "EMP-D"]
    frequencies = [1, 7, 15, 30]

    rows: list[dict[str, Any]] = []
    for idx in range(480):
        emp = employees[idx % len(employees)]
        freq = frequencies[(idx // 2) % len(frequencies)]
        hist_delay = int(rng.poisson(1.8 if emp in ("EMP-B", "EMP-C") else 0.9))
        avg_dur = float(np.clip(rng.normal(4.5 + hist_delay * 1.1, 2.0), 0.5, 24.0))
        prev_overdue = int(rng.binomial(max(1, hist_delay + 1), 0.45))
        dow = int(rng.integers(0, 7))
        rem_hours = float(np.round(rng.uniform(-6.0, 72.0), 2))
        unresolved = int(rng.integers(0, 4))

        # Deterministic latent risk score + small noise to synthesize labels
        score = (
            (1.9 if rem_hours < 0 else (1.1 if rem_hours < 4 else (-0.6 if rem_hours > 24 else 0.2)))
            + 0.45 * hist_delay
            + 0.55 * prev_overdue
            + 0.40 * unresolved
            + 0.08 * avg_dur
            + (0.35 if dow in (4, 5) else 0.0)
            + float(rng.normal(0.0, 0.35))
        )

        if score >= 3.2:
            risk_label = "High"
        elif score >= 1.6:
            risk_label = "Medium"
        else:
            risk_label = "Low"

        rows.append(
            {
                "record_id": f"SYNTH-{idx+1:04d}",
                "dataset_origin": "SYNTHETIC_DEMO_DATA",
                "employee_id": emp,
                "task_frequency_days": freq,
                "historical_delay_count": hist_delay,
                "avg_completion_duration_hours": round(avg_dur, 2),
                "previous_overdue_tasks": prev_overdue,
                "day_of_week": dow,
                "remaining_hours_before_deadline": rem_hours,
                "unresolved_cycle_count": unresolved,
                "risk_label": risk_label,
            }
        )

    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)

    return csv_path


def _rule_based_risk_score(req: RiskPredictionRequest) -> RiskPredictionResponse:
    """Explicit rule-based risk fallback when insufficient historical data is available."""
    score = 0.0
    if req.remaining_hours_before_deadline <= 0:
        score += 0.50
    elif req.remaining_hours_before_deadline <= 4:
        score += 0.35
    elif req.remaining_hours_before_deadline <= 12:
        score += 0.18

    score += min(0.25, req.historical_delay_count * 0.06)
    score += min(0.20, req.previous_overdue_tasks * 0.07)
    score += min(0.15, req.unresolved_cycle_count * 0.06)
    if req.avg_completion_duration_hours > 8:
        score += 0.08

    prob = float(min(0.99, max(0.05, round(score, 3))))
    if prob >= 0.65:
        level: Literal["Low", "Medium", "High"] = "High"
        action = "Send immediate pre-deadline nudge and alert manager if unresolved near cutoff."
    elif prob >= 0.35:
        level = "Medium"
        action = "Schedule mid-cycle reminder and verify proof readiness."
    else:
        level = "Low"
        action = "Continue standard automated monitoring."

    return RiskPredictionResponse(
        risk_level=level,
        risk_probability=prob,
        probabilities={
            "Low": round(max(0.0, 1.0 - prob), 3),
            "Medium": round(min(prob, 0.5), 3),
            "High": round(prob if level == "High" else prob * 0.4, 3),
        },
        model_used="RuleBasedRiskScorer (Fallback)",
        is_synthetic_demo_model=True,
        suggested_preventive_action=action,
        feature_contributions={
            "remaining_hours_before_deadline": req.remaining_hours_before_deadline,
            "historical_delay_count": req.historical_delay_count,
            "previous_overdue_tasks": req.previous_overdue_tasks,
            "unresolved_cycle_count": req.unresolved_cycle_count,
        },
    )


class MLRiskService:
    """Trains & serves Scikit-learn overdue-risk classifiers with rule-based fallback."""

    def __init__(self):
        self.bundle: dict[str, Any] | None = None
        if MODEL_ARTIFACT_PATH.exists():
            try:
                self.bundle = joblib.load(MODEL_ARTIFACT_PATH)
            except Exception:
                self.bundle = None

    def train_models(self, csv_path: Path = SYNTHETIC_CSV_PATH) -> dict[str, Any]:
        ensure_synthetic_dataset(csv_path)
        df = pd.read_csv(csv_path)
        if len(df) < MIN_TRAINING_SAMPLES:
            return {
                "trained": False,
                "reason": f"Insufficient training records ({len(df)} < {MIN_TRAINING_SAMPLES}); rule-based scorer active.",
                "sample_count": len(df),
            }

        X = df[FEATURE_COLUMNS]
        y = df["risk_label"]

        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.2, random_state=42, stratify=y
        )

        numeric_features = [c for c in FEATURE_COLUMNS if c != "employee_id"]
        categorical_features = ["employee_id"]

        preprocessor = ColumnTransformer(
            transformers=[
                ("num", StandardScaler(), numeric_features),
                ("cat", OneHotEncoder(handle_unknown="ignore"), categorical_features),
            ]
        )

        lr_pipeline = Pipeline(
            steps=[
                ("prep", preprocessor),
                ("clf", LogisticRegression(max_iter=1000, random_state=42)),
            ]
        )
        rf_pipeline = Pipeline(
            steps=[
                ("prep", preprocessor),
                ("clf", RandomForestClassifier(n_estimators=120, max_depth=8, random_state=42)),
            ]
        )

        lr_pipeline.fit(X_train, y_train)
        rf_pipeline.fit(X_train, y_train)

        lr_preds = lr_pipeline.predict(X_test)
        rf_preds = rf_pipeline.predict(X_test)

        lr_metrics = {
            "accuracy": round(float(accuracy_score(y_test, lr_preds)), 4),
            "f1_macro": round(float(f1_score(y_test, lr_preds, average="macro")), 4),
        }
        rf_metrics = {
            "accuracy": round(float(accuracy_score(y_test, rf_preds)), 4),
            "f1_macro": round(float(f1_score(y_test, rf_preds, average="macro")), 4),
        }

        best_name = (
            "RandomForestClassifier"
            if rf_metrics["f1_macro"] >= lr_metrics["f1_macro"]
            else "LogisticRegression"
        )
        best_pipeline = rf_pipeline if best_name == "RandomForestClassifier" else lr_pipeline

        bundle = {
            "best_model_name": best_name,
            "best_pipeline": best_pipeline,
            "logistic_regression": lr_pipeline,
            "random_forest": rf_pipeline,
            "metrics": {
                "LogisticRegression": lr_metrics,
                "RandomForestClassifier": rf_metrics,
            },
            "training_samples": len(df),
            "is_synthetic_demo_model": True,
            "dataset_path": str(csv_path),
        }
        joblib.dump(bundle, MODEL_ARTIFACT_PATH)
        self.bundle = bundle
        return self.get_model_info()

    def get_model_info(self) -> dict[str, Any]:
        if self.bundle is None:
            return self.train_models()
        return {
            "trained": True,
            "best_model_name": self.bundle["best_model_name"],
            "metrics": self.bundle["metrics"],
            "training_samples": self.bundle["training_samples"],
            "is_synthetic_demo_model": self.bundle["is_synthetic_demo_model"],
            "disclaimer": (
                "Prototype ML model trained on synthetic demonstration records (sample-data/synthetic_task_history.csv). "
                "Designed to be retrained on real historical Task_Cycles once sufficient operational data accrues."
            ),
        }

    def predict(
        self,
        req: RiskPredictionRequest,
        model_choice: Literal["best", "logistic_regression", "random_forest", "rule_based"] = "best",
    ) -> RiskPredictionResponse:
        if model_choice == "rule_based":
            return _rule_based_risk_score(req)

        if self.bundle is None:
            self.train_models()

        if self.bundle is None:
            return _rule_based_risk_score(req)

        if model_choice == "logistic_regression":
            pipe = self.bundle["logistic_regression"]
            model_name = "LogisticRegression (Synthetic Demo)"
        elif model_choice == "random_forest":
            pipe = self.bundle["random_forest"]
            model_name = "RandomForestClassifier (Synthetic Demo)"
        else:
            pipe = self.bundle["best_pipeline"]
            model_name = f"{self.bundle['best_model_name']} (Synthetic Demo)"

        row_df = pd.DataFrame([req.model_dump()])[FEATURE_COLUMNS]
        classes = list(pipe.named_steps["clf"].classes_)
        probs_arr = pipe.predict_proba(row_df)[0]
        prob_map = {str(cls): round(float(p), 4) for cls, p in zip(classes, probs_arr)}

        predicted_label = str(pipe.predict(row_df)[0])
        if predicted_label not in ("Low", "Medium", "High"):
            predicted_label = "Medium"

        high_or_med_prob = round(
            float(prob_map.get("High", 0.0) + 0.5 * prob_map.get("Medium", 0.0)), 4
        )

        if predicted_label == "High":
            action = "High delay risk: trigger early reminder, verify Ticket/WhatsApp proof readiness, and notify manager."
        elif predicted_label == "Medium":
            action = "Moderate delay risk: send reminder 2 hours before deadline."
        else:
            action = "Low delay risk: standard SLA monitoring sufficient."

        return RiskPredictionResponse(
            risk_level=predicted_label,  # type: ignore[arg-type]
            risk_probability=round(float(prob_map.get(predicted_label, high_or_med_prob)), 4),
            probabilities={
                "Low": prob_map.get("Low", 0.0),
                "Medium": prob_map.get("Medium", 0.0),
                "High": prob_map.get("High", 0.0),
            },
            model_used=model_name,
            is_synthetic_demo_model=True,
            suggested_preventive_action=action,
            feature_contributions={
                "remaining_hours_before_deadline": req.remaining_hours_before_deadline,
                "historical_delay_count": req.historical_delay_count,
                "previous_overdue_tasks": req.previous_overdue_tasks,
                "unresolved_cycle_count": req.unresolved_cycle_count,
            },
        )


ml_risk_service = MLRiskService()
