import json
from math import ceil
from pathlib import Path

import joblib
import pandas as pd
from app.core.config import settings
from app.db.database import get_session_factory
from app.models import PredictionJob, Startup
from app.workers.celery_app import celery_app
from ml.src.explainability.shap_explainer import explain_prediction
from ml.src.features.provenance import model_feature_names, validate_feature_provenance
from ml.src.labels.build_labels import load_label_definition
from ml.src.readiness.service import assess_readiness


@celery_app.task(name="fundability.score_startup")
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
            return {"status": job.status, "error_code": job.error_code}
        feature_values = startup.evidence.get("model_features")
        if not isinstance(feature_values, dict):
            job.status = "failed"
            job.error_code = "SCORING_FEATURES_UNAVAILABLE"
            db.commit()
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
        return {"status": job.status, "error_code": job.error_code, "result": job.result}
