"""API endpoints for Universal Data Processing, Intelligent Profiling, Mapping & Multi-Module Routing."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.security import require_role
from app.core.config import settings
from app.db.database import get_db
from app.models import DataIngestionJob, FounderDataEntity, User
from app.services.notifications import notify_user
from app.services.storage import delete_upload, resolve_upload_path, sanitize_filename
from app.services.universal_ingestion import (
    DESTINATION_CATALOG,
    IngestionError,
    analyze_uploaded_file,
    compute_sha256_file,
    detect_file_format,
    execute_ingestion_job,
    get_transaction_aggregates_summary,
)

logger = logging.getLogger(__name__)
router = APIRouter(tags=["universal-ingestion"])


def _serialize_job(job: DataIngestionJob) -> dict[str, Any]:
    return {
        "id": job.id,
        "filename": job.filename,
        "file_format": job.file_format,
        "file_size_bytes": job.file_size_bytes,
        "sha256_hash": job.sha256_hash,
        "status": job.status,
        "detected_dataset_type": job.detected_dataset_type,
        "recommended_destination": job.recommended_destination,
        "selected_dataset_type": job.selected_dataset_type,
        "selected_destination": job.selected_destination,
        "sheet_names": job.sheet_names or [],
        "selected_sheet": job.selected_sheet,
        "row_count": job.row_count,
        "valid_row_count": job.valid_row_count,
        "invalid_row_count": job.invalid_row_count,
        "duplicate_row_count": job.duplicate_row_count,
        "data_classification": job.data_classification,
        "analysis_report": job.analysis_report or {},
        "mapping_override": job.mapping_override or {},
        "import_options": job.import_options or {},
        "progress_pct": job.progress_pct,
        "processed_rows": job.processed_rows,
        "error_message": job.error_message,
        "result_summary": job.result_summary or {},
        "created_at": job.created_at.isoformat() if job.created_at else None,
        "updated_at": job.updated_at.isoformat() if job.updated_at else None,
        "completed_at": job.completed_at.isoformat() if job.completed_at else None,
    }


def _stream_upload_to_disk(upload: UploadFile, extension: str, max_bytes: int) -> tuple[str, Path, int]:
    root = Path(settings.upload_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    storage_key = f"{uuid4().hex}.{extension}"
    target = root / storage_key
    size = 0
    try:
        with target.open("wb") as out:
            while True:
                chunk = upload.file.read(1024 * 1024)
                if not chunk:
                    break
                size += len(chunk)
                if size > max_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"File exceeds the maximum universal upload limit of {max_bytes // (1024 * 1024)} MB.",
                    )
                out.write(chunk)
    except HTTPException:
        if target.exists():
            target.unlink()
        raise
    except Exception as exc:
        if target.exists():
            target.unlink()
        raise HTTPException(status_code=500, detail=f"Failed to store uploaded file: {exc}") from exc
    if size == 0:
        if target.exists():
            target.unlink()
        raise HTTPException(status_code=422, detail="Uploaded file is empty.")
    return storage_key, target, size


@router.get("/ingestion/destinations")
def list_ingestion_destinations(user: User = Depends(require_role("founder"))):
    return {
        "destinations": [
            {"dataset_type": key, **meta}
            for key, meta in DESTINATION_CATALOG.items()
        ]
    }


@router.post("/ingestion/upload")
def upload_and_analyze(
    file: UploadFile = File(...),
    selected_sheet: str = Form(default=""),
    selected_dataset_type: str = Form(default=""),
    date_format: str = Form(default=""),
    revenue_unit: str = Form(default=""),
    currency: str = Form(default=""),
    mapping_json: str = Form(default=""),
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    safe_name = sanitize_filename(file.filename or "dataset", "dataset")
    try:
        file_format = detect_file_format(safe_name)
    except IngestionError as exc:
        raise HTTPException(
            status_code=422,
            detail={"message": str(exc), "error_code": exc.error_code, "suggestion": exc.suggestion},
        ) from exc

    mapping_override: dict[str, str] = {}
    if mapping_json.strip():
        try:
            parsed = json.loads(mapping_json)
            if isinstance(parsed, dict):
                mapping_override = {str(k): str(v) for k, v in parsed.items()}
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=422, detail="mapping_json must be a valid JSON object.") from exc

    storage_key, target_path, file_size = _stream_upload_to_disk(
        file, file_format, settings.max_universal_upload_bytes
    )
    sha256_hash = compute_sha256_file(target_path)

    # Check duplicate upload by hash for honest warning (never silently drop or overwrite)
    existing_dup = db.scalar(
        select(DataIngestionJob)
        .where(
            DataIngestionJob.user_id == user.id,
            DataIngestionJob.sha256_hash == sha256_hash,
            DataIngestionJob.status == "completed",
        )
        .order_by(desc(DataIngestionJob.created_at))
    )

    try:
        report = analyze_uploaded_file(
            target_path,
            safe_name,
            file_format,
            selected_sheet=selected_sheet or None,
            mapping_override=mapping_override or None,
            date_format=date_format,
            currency=currency,
            revenue_unit=revenue_unit,
            selected_dataset_type=selected_dataset_type,
        )
    except IngestionError as exc:
        delete_upload(storage_key)
        raise HTTPException(
            status_code=422,
            detail={"message": str(exc), "error_code": exc.error_code, "suggestion": exc.suggestion},
        ) from exc
    except Exception as exc:
        delete_upload(storage_key)
        raise HTTPException(
            status_code=422,
            detail={"message": f"Could not analyze file: {exc}", "error_code": "ANALYSIS_FAILED"},
        ) from exc

    if existing_dup is not None:
        report["duplicate_upload_warning"] = (
            f"An identical file ('{existing_dup.filename}') was already imported on "
            f"{existing_dup.completed_at.isoformat() if existing_dup.completed_at else existing_dup.created_at.isoformat()}."
        )
        report["previous_job_id"] = existing_dup.id

    ds_type = report.get("detected_dataset_type") or "unknown"
    dest_meta = DESTINATION_CATALOG.get(ds_type, DESTINATION_CATALOG["unknown"])
    job = DataIngestionJob(
        user_id=user.id,
        filename=safe_name,
        file_format=file_format,
        file_size_bytes=file_size,
        sha256_hash=sha256_hash,
        storage_key=storage_key,
        status="needs_clarification" if report.get("needs_clarification") else "preview_ready",
        detected_dataset_type=ds_type,
        recommended_destination=dest_meta["destination"],
        selected_dataset_type=selected_dataset_type or ds_type,
        selected_destination=dest_meta["destination"],
        sheet_names=report.get("sheet_names") or [],
        selected_sheet=report.get("selected_sheet"),
        row_count=int(report.get("row_count") or 0),
        valid_row_count=int(report.get("valid_row_count") or 0),
        invalid_row_count=int(report.get("invalid_row_count") or 0),
        duplicate_row_count=int(report.get("duplicate_row_count") or 0),
        data_classification=report.get("data_classification") or "user_uploaded_unverified",
        analysis_report=report,
        mapping_override=mapping_override,
        import_options={
            "date_format": date_format or report.get("date_format_detected") or "",
            "revenue_unit": revenue_unit or report.get("unit_detected") or "INR",
            "currency": currency or report.get("currency_detected") or "INR",
            "sheet_name": report.get("selected_sheet"),
            "allow_synthetic": False,
        },
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return _serialize_job(job)


@router.post("/ingestion/jobs/{job_id}/preview")
def update_job_preview(
    job_id: str,
    payload: dict[str, Any],
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    job = db.get(DataIngestionJob, job_id)
    if job is None or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Ingestion job not found.")

    target_path = resolve_upload_path(job.storage_key)
    if not target_path.is_file():
        raise HTTPException(status_code=404, detail="Uploaded source file is no longer available.")

    mapping_override = payload.get("mapping_override") or job.mapping_override or {}
    if not isinstance(mapping_override, dict):
        raise HTTPException(status_code=422, detail="mapping_override must be an object.")
    selected_sheet = payload.get("selected_sheet") or job.selected_sheet
    sheet_changed = bool(payload.get("selected_sheet") and payload.get("selected_sheet") != job.selected_sheet)
    explicit_ds_type = str(payload.get("selected_dataset_type") or "")
    selected_dataset_type = explicit_ds_type if explicit_ds_type else ("" if sheet_changed else (job.selected_dataset_type or ""))
    date_format = str(payload.get("date_format") or "")
    revenue_unit = str(payload.get("revenue_unit") or "")
    currency = str(payload.get("currency") or "")
    allow_synthetic = bool(payload.get("allow_synthetic", False))

    try:
        report = analyze_uploaded_file(
            target_path,
            job.filename,
            job.file_format,
            selected_sheet=selected_sheet,
            mapping_override=mapping_override,
            date_format=date_format,
            currency=currency,
            revenue_unit=revenue_unit,
            selected_dataset_type=selected_dataset_type,
        )
    except IngestionError as exc:
        raise HTTPException(
            status_code=422,
            detail={"message": str(exc), "error_code": exc.error_code, "suggestion": exc.suggestion},
        ) from exc

    ds_type = selected_dataset_type if selected_dataset_type in DESTINATION_CATALOG else (report.get("detected_dataset_type") or "unknown")
    dest_meta = DESTINATION_CATALOG.get(ds_type, DESTINATION_CATALOG["unknown"])
    job.mapping_override = mapping_override
    job.selected_sheet = report.get("selected_sheet")
    job.detected_dataset_type = report.get("detected_dataset_type") or ds_type
    job.recommended_destination = report.get("recommended_destination") or dest_meta["destination"]
    job.selected_dataset_type = ds_type
    job.selected_destination = dest_meta["destination"]
    job.row_count = int(report.get("row_count") or 0)
    job.valid_row_count = int(report.get("valid_row_count") or 0)
    job.invalid_row_count = int(report.get("invalid_row_count") or 0)
    job.duplicate_row_count = int(report.get("duplicate_row_count") or 0)
    job.data_classification = report.get("data_classification") or job.data_classification
    job.analysis_report = report
    job.import_options = {
        "date_format": date_format or report.get("date_format_detected") or "",
        "revenue_unit": revenue_unit or report.get("unit_detected") or "INR",
        "currency": currency or report.get("currency_detected") or "INR",
        "sheet_name": report.get("selected_sheet"),
        "allow_synthetic": allow_synthetic,
    }
    job.status = "needs_clarification" if report.get("needs_clarification") else "preview_ready"
    db.commit()
    db.refresh(job)
    return _serialize_job(job)


@router.post("/ingestion/jobs/{job_id}/confirm")
def confirm_ingestion_job(
    job_id: str,
    payload: dict[str, Any] | None = None,
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    job = db.get(DataIngestionJob, job_id)
    if job is None or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Ingestion job not found.")
    if job.status in {"processing", "queued"}:
        raise HTTPException(status_code=409, detail="Ingestion job is already running.")

    body = payload or {}
    if body.get("mapping_override") and isinstance(body["mapping_override"], dict):
        job.mapping_override = {str(k): str(v) for k, v in body["mapping_override"].items()}
    if body.get("selected_dataset_type") in DESTINATION_CATALOG:
        job.selected_dataset_type = body["selected_dataset_type"]
        job.selected_destination = DESTINATION_CATALOG[job.selected_dataset_type]["destination"]
    if body.get("selected_sheet"):
        job.selected_sheet = str(body["selected_sheet"])

    opts = dict(job.import_options or {})
    for key in ("date_format", "revenue_unit", "currency", "sheet_name"):
        if key in body and body[key] is not None:
            opts[key] = body[key]
    if "allow_synthetic" in body:
        opts["allow_synthetic"] = bool(body["allow_synthetic"])
    job.import_options = opts

    if job.data_classification == "synthetic_demo" and not opts.get("allow_synthetic"):
        raise HTTPException(
            status_code=422,
            detail="Synthetic/demo markers detected. Check 'I understand this is synthetic/demo data' to confirm import.",
        )

    run_async = bool(body.get("run_async")) or bool((job.analysis_report or {}).get("async_recommended"))
    db.commit()

    if run_async:
        try:
            from app.workers.tasks import run_universal_ingestion

            job.status = "queued"
            job.progress_pct = 2
            db.commit()
            run_universal_ingestion.delay(job.id)
            db.refresh(job)
            return _serialize_job(job)
        except Exception as exc:
            logger.warning("Celery dispatch failed for ingestion job %s, executing inline: %s", job.id, exc)

    try:
        summary = execute_ingestion_job(db, job)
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
    except IngestionError as exc:
        raise HTTPException(
            status_code=422,
            detail={"message": str(exc), "error_code": exc.error_code, "suggestion": exc.suggestion},
        ) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Import failed: {exc}") from exc

    db.refresh(job)
    return _serialize_job(job)


@router.get("/ingestion/jobs")
def list_ingestion_jobs(
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    jobs = db.scalars(
        select(DataIngestionJob)
        .where(DataIngestionJob.user_id == user.id)
        .order_by(desc(DataIngestionJob.created_at))
        .offset(offset)
        .limit(limit)
    ).all()
    return {"jobs": [_serialize_job(j) for j in jobs]}


@router.get("/ingestion/jobs/{job_id}")
def get_ingestion_job(
    job_id: str,
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    job = db.get(DataIngestionJob, job_id)
    if job is None or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Ingestion job not found.")
    return _serialize_job(job)


@router.post("/ingestion/jobs/{job_id}/retry")
def retry_ingestion_job(
    job_id: str,
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    job = db.get(DataIngestionJob, job_id)
    if job is None or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Ingestion job not found.")
    if job.status not in {"failed", "preview_ready", "needs_clarification"}:
        raise HTTPException(status_code=409, detail="Only failed or pending jobs can be retried.")
    return confirm_ingestion_job(job_id, payload={}, user=user, db=db)


@router.delete("/ingestion/jobs/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_ingestion_job(
    job_id: str,
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    job = db.get(DataIngestionJob, job_id)
    if job is None or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Ingestion job not found.")
    storage_key = job.storage_key
    db.delete(job)
    db.commit()
    try:
        delete_upload(storage_key)
    except Exception:
        pass


@router.get("/founders/me/transaction-aggregates")
def get_founder_transaction_aggregates(
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    return get_transaction_aggregates_summary(db, user.id)


@router.get("/founders/me/data-entities")
def list_founder_data_entities(
    entity_type: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    stmt = select(FounderDataEntity).where(FounderDataEntity.founder_id == user.id)
    if entity_type:
        stmt = stmt.where(FounderDataEntity.entity_type == entity_type)
    rows = db.scalars(stmt.order_by(desc(FounderDataEntity.created_at)).offset(offset).limit(limit)).all()
    return {
        "entities": [
            {
                "id": r.id,
                "ingestion_job_id": r.ingestion_job_id,
                "entity_type": r.entity_type,
                "destination_module": r.destination_module,
                "source_row_number": r.source_row_number,
                "record_date": r.record_date,
                "period_month": r.period_month,
                "record_key": r.record_key,
                "amount_inr": float(r.amount_inr) if r.amount_inr is not None else None,
                "original_currency": r.original_currency,
                "normalized_data": r.normalized_data,
                "data_classification": r.data_classification,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }
