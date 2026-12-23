import json
from datetime import datetime, timezone
from math import ceil
from pathlib import Path
from sqlalchemy.exc import SQLAlchemyError

import joblib
import pandas as pd
from app.core.config import settings
from app.db.database import get_session_factory
from app.models import AccountNotificationPreference, InvestorDocumentAnalysis, PredictionJob, Startup, User
from app.services.document_analysis import analyze_document_content, extract_document_with_metadata
from app.services.email_verification import EmailDeliveryUnavailable, deliver_notification_email
from app.services.notifications import notify_user
from app.services.storage import read_bytes
from app.workers.celery_app import celery_app
from ml.src.explainability.shap_explainer import explain_prediction
from ml.src.features.provenance import model_feature_names, validate_feature_provenance
from ml.src.labels.build_labels import load_label_definition
from ml.src.readiness.service import assess_readiness


def _notify_scoring_job(db, job: PredictionJob) -> None:
    notify_user(
        db,
        job.user_id,
        title="Fundability assessment completed" if job.status == "completed" else "Fundability assessment unavailable",
        body=(
            "Your latest fundability scoring job completed."
            if job.status == "completed"
            else f"Scoring job stopped with status {job.error_code or 'failed'}."
        ),
        category="fundability",
        priority="normal" if job.status == "completed" else "high",
        action_url="/founder/agent",
        event_key=f"score_job:{job.id}:{job.status}",
        commit=True,
    )


@celery_app.task(
    name="fundability.score_startup",
    acks_late=True,
    autoretry_for=(SQLAlchemyError,),
    retry_backoff=True,
    max_retries=2,
)
def score_startup(job_id: str) -> dict:
    """Fail explicitly when deployable model artifacts or dated features are unavailable."""
    factory = get_session_factory()
    with factory() as db:
        job = db.get(PredictionJob, job_id)
        if job is None:
            return {"status": "failed", "error_code": "JOB_NOT_FOUND"}
        startup = db.get(Startup, job.startup_id)
        metadata_path = Path(settings.model_dir) / "model_metadata.json"
        model_path = Path(settings.model_dir) / "funding_probability_model.joblib"
        calibrator_path = Path(settings.model_dir) / "funding_probability_calibrator.joblib"
        background_path = Path(settings.model_dir) / "explanation_background.json"
        if startup is None or not all(path.exists() for path in (
            metadata_path, model_path, calibrator_path, background_path
        )):
            job.status = "failed"
            job.error_code = "MODEL_UNAVAILABLE"
            db.commit()
            _notify_scoring_job(db, job)
            return {"status": job.status, "error_code": job.error_code}
        feature_values = startup.evidence.get("model_features")
        if not isinstance(feature_values, dict):
            job.status = "failed"
            job.error_code = "SCORING_FEATURES_UNAVAILABLE"
            db.commit()
            _notify_scoring_job(db, job)
            return {"status": job.status, "error_code": job.error_code}
        try:
            metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
            label_definition = load_label_definition()
            if (
                metadata["label_name"] != label_definition["name"]
                or int(metadata["horizon_days"]) != int(label_definition["horizon_days"])
            ):
                raise ValueError("model artifact does not match the configured funding-event label")
            features = list(feature_values.values())
            feature_names = model_feature_names(features)
            validate_feature_provenance(features)
            columns = metadata["feature_columns"]
            if set(feature_names) != set(columns):
                raise ValueError("startup feature schema does not match model artifact")
            model = joblib.load(model_path)
            calibrator = joblib.load(calibrator_path)
            instance = pd.DataFrame([{
                feature["name"]: feature["value"] for feature in features
            }], columns=columns)
            uncalibrated = float(model.predict_proba(instance)[0, 1])
            probability = float(calibrator.predict([uncalibrated])[0])
            background = pd.DataFrame(
                [json.loads(background_path.read_text(encoding="utf-8"))], columns=columns
            )
            factors = explain_prediction(model, background, instance)
            job.result = {
                "funding_probability": probability,
                "horizon_days": int(label_definition["horizon_days"]),
                "horizon_months": ceil(int(label_definition["horizon_days"]) / 30.4375),
                "model_version": metadata["model_version"],
                "model": metadata["selected_model"],
                "top_factors": factors,
                "disclaimer": "Funding probability is an estimate, not a guarantee.",
                "context": "Estimate uses dated, provenance-validated profile features; no prediction guarantee.",
                "founder_readiness": assess_readiness(startup.evidence),
            }
            if metadata.get("synthetic"):
                job.result["data_notice"] = "synthetic data, not real-world performance"
            job.status = "completed"
            job.error_code = None
        except (KeyError, TypeError, ValueError, ImportError, OSError, RuntimeError):
            job.status = "failed"
            job.error_code = "SCORING_OR_EXPLANATION_UNAVAILABLE"
        db.commit()
        _notify_scoring_job(db, job)
        return {"status": job.status, "error_code": job.error_code, "result": job.result}


@celery_app.task(
    name="fundability.send_notification_email",
    autoretry_for=(EmailDeliveryUnavailable,),
    retry_backoff=True,
    max_retries=3,
)
def send_notification_email(user_id: str, category: str, subject: str, body: str) -> dict:
    """Dispatch an account-scoped email notification only when SMTP and user preference allow it."""
    if not settings.smtp_host or not settings.smtp_sender_email:
        return {"status": "skipped", "reason": "SMTP_UNCONFIGURED"}
    factory = get_session_factory()
    with factory() as db:
        user = db.get(User, user_id)
        if user is None:
            return {"status": "skipped", "reason": "USER_NOT_FOUND"}
        pref = db.get(AccountNotificationPreference, (user_id, category))
        if pref is None or not pref.email_enabled:
            return {"status": "skipped", "reason": "EMAIL_DISABLED"}
        deliver_notification_email(user.email, subject, body)
        return {"status": "sent"}


def process_document_analysis(analysis_id: str, db=None) -> dict:
    """Extract text, run grounded investment analysis, and persist the result."""
    if db is None:
        factory = get_session_factory()
        with factory() as session:
            return process_document_analysis(analysis_id, db=session)
    record = db.get(InvestorDocumentAnalysis, analysis_id)
    if record is None:
        return {"status": "failed", "error": "ANALYSIS_NOT_FOUND"}
    record.status = "processing"
    db.commit()
    try:
        text = record.extracted_text or ""
        extraction_meta = None
        if record.storage_key and record.filename:
            raw = read_bytes(record.storage_key)
            extraction_meta = extract_document_with_metadata(record.filename, raw)
            text = (extraction_meta.get("text") or "")[:100000]
            record.extracted_text = text
        if not text.strip():
            msg = (extraction_meta or {}).get("ocr_message") or "No extractable text was found in this document."
            record.status = "failed"
            record.error_message = msg
            db.commit()
            return {"status": record.status, "id": record.id}
        result, provider, model = analyze_document_content(record.title, text, extraction_meta=extraction_meta)
        record.result = result
        record.provider = provider
        record.model = model
        record.status = "completed"
        record.error_message = None
        record.completed_at = datetime.now(timezone.utc)
    except Exception as exc:
        record.status = "failed"
        record.error_message = str(exc)[:500]
    db.commit()
    notify_user(
        db,
        record.user_id,
        title="Document analysis completed" if record.status == "completed" else "Document analysis failed",
        body=(
            f"Completed extraction and analysis for {record.title}."
            if record.status == "completed"
            else (record.error_message or f"Analysis failed for {record.title}.")[:240]
        ),
        category="ai_agents",
        priority="normal" if record.status == "completed" else "high",
        action_url="/investor/agents",
        event_key=f"doc_analysis:{record.id}:{record.status}",
        commit=True,
    )
    return {"status": record.status, "id": record.id}


@celery_app.task(
    name="fundability.run_investor_document_analysis",
    acks_late=True,
    autoretry_for=(SQLAlchemyError,),
    retry_backoff=True,
    max_retries=2,
)
def run_investor_document_analysis(analysis_id: str) -> dict:
    return process_document_analysis(analysis_id)


@celery_app.task(
    name="fundability.run_universal_ingestion",
    acks_late=True,
    autoretry_for=(SQLAlchemyError,),
    retry_backoff=True,
    max_retries=1,
)
def run_universal_ingestion(job_id: str) -> dict:
    """Process large universal data ingestion jobs asynchronously with progress & notifications."""
    from app.models import DataIngestionJob
    from app.services.universal_ingestion import execute_ingestion_job

    factory = get_session_factory()
    with factory() as db:
        job = db.get(DataIngestionJob, job_id)
        if job is None:
            return {"status": "failed", "error": "JOB_NOT_FOUND"}

        def _on_progress(pct: int, processed: int) -> None:
            try:
                job.progress_pct = pct
                job.processed_rows = processed
                db.commit()
            except Exception:
                db.rollback()

        try:
            summary = execute_ingestion_job(db, job, progress_callback=_on_progress)
            notify_user(
                db,
                job.user_id,
                title="Data import completed",
                body=f"Imported {summary.get('imported_rows', 0)} record(s) from {job.filename} into {summary.get('destination', 'FinForge')}.",
                category="system",
                priority="normal",
                action_url=summary.get("destination_route") or "/founder/documents",
                event_key=f"ingestion:{job.id}:completed",
                commit=True,
            )
            return {"status": "completed", "job_id": job.id, "summary": summary}
        except Exception as exc:
            notify_user(
                db,
                job.user_id,
                title="Data import failed",
                body=f"Import failed for {job.filename}: {str(exc)[:200]}",
                category="system",
                priority="high",
                action_url="/founder/documents",
                event_key=f"ingestion:{job.id}:failed",
                commit=True,
            )
            return {"status": "failed", "job_id": job.id, "error": str(exc)[:300]}


@celery_app.task(
    name="fundability.notify_matching_investors",
    acks_late=True,
    autoretry_for=(SQLAlchemyError,),
    retry_backoff=True,
    max_retries=2,
)
def notify_matching_investors_task(startup_id: str) -> dict:
    from app.api.v1.messaging_router import notify_matching_investors_sync

    factory = get_session_factory()
    with factory() as db:
        count = notify_matching_investors_sync(db, startup_id)
        return {"status": "completed", "startup_id": startup_id, "notified": count}
