"""Batch 3 API router: Legal Document Vault (with audit trail & consent-gated sharing) + ML Status."""

from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import current_user, require_role
from app.db.database import get_db
from app.models import (
    Consent,
    FounderProfile,
    LegalDocument,
    LegalDocumentAuditLog,
    LegalDocumentShare,
    Startup,
    User,
)
from app.services.feature_builder import get_model_feature_schema
from app.services.notifications import notify_user
from app.services.storage import delete_upload, resolve_upload_path, sanitize_filename, save_bytes

router = APIRouter(tags=["legal-vault-and-ml"])

ALLOWED_LEGAL_CATEGORIES = {
    "incorporation": "incorporation_document",
    "cap_table": "cap_table",
    "compliance": "compliance_status",
    "financial_statements": "financial_statements",
    "sha_agreement": None,
    "ip_assignment": None,
    "tax_filing": None,
    "other": None,
}
ALLOWED_LEGAL_EXTS = {
    ".pdf": ("application/pdf", lambda b: b.startswith(b"%PDF-")),
    ".png": ("image/png", lambda b: b.startswith(b"\x89PNG\r\n\x1a\n")),
    ".jpg": ("image/jpeg", lambda b: b.startswith(b"\xff\xd8\xff")),
    ".jpeg": ("image/jpeg", lambda b: b.startswith(b"\xff\xd8\xff")),
    ".docx": (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        lambda b: b.startswith(b"PK\x03\x04"),
    ),
}


def _has_consent(db: Session, user_id: str, purpose: str) -> bool:
    row = db.scalar(
        select(Consent)
        .where(Consent.user_id == user_id, Consent.purpose == purpose)
        .order_by(desc(Consent.recorded_at))
    )
    return bool(row and row.granted)


def _audit(
    db: Session,
    doc_id: str | None,
    actor_id: str,
    action: str,
    *,
    target_user_id: str | None = None,
    detail: str | None = None,
) -> None:
    db.add(LegalDocumentAuditLog(
        document_id=doc_id,
        actor_user_id=actor_id,
        action=action,
        target_user_id=target_user_id,
        detail=(detail or "")[:300] or None,
    ))


def _serialize_legal_doc(db: Session, doc: LegalDocument, *, include_shares: bool = False) -> dict[str, Any]:
    out = {
        "id": doc.id,
        "founder_id": doc.founder_id,
        "startup_id": doc.startup_id,
        "category": doc.category,
        "title": doc.title,
        "filename": doc.filename,
        "content_type": doc.content_type,
        "size_bytes": doc.size_bytes,
        "sha256_hash": doc.sha256_hash,
        "verification_status": doc.verification_status,
        "visibility": doc.visibility,
        "created_at": doc.created_at.isoformat() if doc.created_at else None,
        "updated_at": doc.updated_at.isoformat() if doc.updated_at else None,
    }
    if include_shares:
        shares = db.scalars(
            select(LegalDocumentShare).where(LegalDocumentShare.document_id == doc.id)
        ).all()
        out["shared_with"] = [s.investor_id for s in shares]
    return out


@router.post("/founders/me/legal-documents", status_code=status.HTTP_201_CREATED)
async def upload_legal_document(
    file: UploadFile = File(...),
    category: str = Form(default="other"),
    title: str = Form(default=""),
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    if not _has_consent(db, user.id, "document_storage"):
        raise HTTPException(status_code=403, detail="Active document_storage consent is required to upload legal documents.")
    cat = (category or "other").strip().lower()
    if cat not in ALLOWED_LEGAL_CATEGORIES:
        raise HTTPException(status_code=422, detail=f"Unsupported legal category '{cat}'. Allowed: {sorted(ALLOWED_LEGAL_CATEGORIES)}")

    safe_name = sanitize_filename(file.filename or "legal-doc.pdf", "legal-doc.pdf")
    ext = Path(safe_name).suffix.lower()
    spec = ALLOWED_LEGAL_EXTS.get(ext)
    if spec is None:
        raise HTTPException(status_code=422, detail="Allowed legal document formats: PDF, PNG, JPG, JPEG, DOCX.")

    content = await file.read(settings.max_upload_bytes + 1)
    if not content:
        raise HTTPException(status_code=422, detail="Uploaded file is empty.")
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="File exceeds maximum upload limit.")
    expected_mime, magic_check = spec
    if not magic_check(content):
        raise HTTPException(status_code=422, detail=f"File content does not match declared {ext.upper()} format.")

    storage_key = save_bytes(ext, content)
    sha256_hash = hashlib.sha256(content).hexdigest()
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    doc_title = (title or Path(safe_name).stem).strip()[:160] or safe_name

    doc = LegalDocument(
        founder_id=user.id,
        startup_id=startup.id if startup else None,
        category=cat,
        title=doc_title,
        filename=safe_name,
        storage_key=storage_key,
        content_type=expected_mime,
        size_bytes=len(content),
        sha256_hash=sha256_hash,
        verification_status="self_reported",  # always server-controlled
        visibility="private",
    )
    db.add(doc)
    db.flush()
    _audit(db, doc.id, user.id, "uploaded", detail=f"category={cat}, file={safe_name}")

    # Auto-derive readiness evidence as self_reported (never downgrading reviewer-verified items)
    ev_key = ALLOWED_LEGAL_CATEGORIES.get(cat)
    if startup is not None and ev_key:
        ev = dict(startup.evidence or {})
        prev = ev.get(ev_key) if isinstance(ev.get(ev_key), dict) else {}
        if prev.get("verification_status") != "verified":
            ev[ev_key] = {
                "present": True,
                "source": f"legal_vault:{doc.id}",
                "verification_status": "self_reported",
            }
            startup.evidence = ev

    notify_user(
        db,
        user.id,
        title="Legal document stored",
        body=f"Stored '{doc_title}' ({cat.replace('_', ' ')}) privately in your Legal Document Vault.",
        category="documents",
        priority="normal",
        action_url="/founder/documents",
        event_key=f"legal_upload:{doc.id}",
        commit=False,
    )
    db.commit()
    db.refresh(doc)
    return _serialize_legal_doc(db, doc, include_shares=True)


@router.get("/founders/me/legal-documents")
def list_legal_documents(
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    docs = db.scalars(
        select(LegalDocument)
        .where(LegalDocument.founder_id == user.id)
        .order_by(desc(LegalDocument.created_at))
    ).all()
    return {"documents": [_serialize_legal_doc(db, d, include_shares=True) for d in docs]}


@router.get("/founders/me/legal-documents/{doc_id}/download")
def download_founder_legal_document(
    doc_id: str,
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    doc = db.get(LegalDocument, doc_id)
    if doc is None or doc.founder_id != user.id:
        raise HTTPException(status_code=404, detail="Legal document not found.")
    path = resolve_upload_path(doc.storage_key)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Stored file not found.")
    _audit(db, doc.id, user.id, "downloaded", detail="owner_download")
    db.commit()
    return FileResponse(path, media_type=doc.content_type, filename=doc.filename)


@router.delete("/founders/me/legal-documents/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_legal_document(
    doc_id: str,
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    doc = db.get(LegalDocument, doc_id)
    if doc is None or doc.founder_id != user.id:
        raise HTTPException(status_code=404, detail="Legal document not found.")
    storage_key = doc.storage_key
    _audit(db, doc.id, user.id, "deleted", detail=f"file={doc.filename}")
    db.delete(doc)
    db.commit()
    try:
        delete_upload(storage_key)
    except Exception:
        pass


@router.post("/founders/me/legal-documents/{doc_id}/share", status_code=status.HTTP_201_CREATED)
def share_legal_document(
    doc_id: str,
    payload: dict,
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    doc = db.get(LegalDocument, doc_id)
    if doc is None or doc.founder_id != user.id:
        raise HTTPException(status_code=404, detail="Legal document not found.")
    if not _has_consent(db, user.id, "document_storage"):
        raise HTTPException(status_code=403, detail="Active document_storage consent is required.")
    investor_id = str(payload.get("investor_id") or "").strip()
    inv = db.get(User, investor_id)
    if inv is None or inv.role != "investor":
        raise HTTPException(status_code=404, detail="Target investor account not found.")

    existing = db.scalar(
        select(LegalDocumentShare).where(
            LegalDocumentShare.document_id == doc.id,
            LegalDocumentShare.investor_id == investor_id,
        )
    )
    if existing is None:
        db.add(LegalDocumentShare(document_id=doc.id, founder_id=user.id, investor_id=investor_id))
        doc.visibility = "shared_only"
        _audit(db, doc.id, user.id, "shared", target_user_id=investor_id, detail=f"file={doc.filename}")
        notify_user(
            db,
            investor_id,
            title="Legal document shared with you",
            body=f"A founder shared '{doc.title}' ({doc.category.replace('_', ' ')}) with you.",
            category="documents",
            priority="normal",
            action_url="/investor/documents",
            event_key=f"legal_share:{doc.id}:{investor_id}",
            commit=False,
        )
        db.commit()
    return _serialize_legal_doc(db, doc, include_shares=True)


@router.delete("/founders/me/legal-documents/{doc_id}/share/{investor_id}", status_code=status.HTTP_204_NO_CONTENT)
def unshare_legal_document(
    doc_id: str,
    investor_id: str,
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    doc = db.get(LegalDocument, doc_id)
    if doc is None or doc.founder_id != user.id:
        raise HTTPException(status_code=404, detail="Legal document not found.")
    share = db.scalar(
        select(LegalDocumentShare).where(
            LegalDocumentShare.document_id == doc.id,
            LegalDocumentShare.investor_id == investor_id,
        )
    )
    if share is not None:
        db.delete(share)
        _audit(db, doc.id, user.id, "unshared", target_user_id=investor_id)
        db.commit()
        remaining = db.scalars(
            select(LegalDocumentShare.id).where(LegalDocumentShare.document_id == doc.id)
        ).all()
        if not remaining:
            doc.visibility = "private"
            db.commit()


@router.get("/founders/me/legal-documents/{doc_id}/audit")
def legal_document_audit(
    doc_id: str,
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    doc = db.get(LegalDocument, doc_id)
    if doc is None or doc.founder_id != user.id:
        raise HTTPException(status_code=404, detail="Legal document not found.")
    logs = db.scalars(
        select(LegalDocumentAuditLog)
        .where(LegalDocumentAuditLog.document_id == doc.id)
        .order_by(desc(LegalDocumentAuditLog.created_at))
    ).all()
    return {
        "document_id": doc.id,
        "audit_logs": [
            {
                "id": log.id,
                "action": log.action,
                "actor_user_id": log.actor_user_id,
                "target_user_id": log.target_user_id,
                "detail": log.detail,
                "created_at": log.created_at.isoformat() if log.created_at else None,
            }
            for log in logs
        ],
    }


@router.get("/investors/me/shared-legal-documents")
def list_investor_shared_legal_documents(
    user: User = Depends(require_role("investor")),
    db: Session = Depends(get_db),
):
    if not _has_consent(db, user.id, "account_storage"):
        raise HTTPException(status_code=403, detail="Account processing consent is unavailable")
    shares = db.scalars(
        select(LegalDocumentShare)
        .where(LegalDocumentShare.investor_id == user.id)
        .order_by(desc(LegalDocumentShare.created_at))
    ).all()
    if not shares:
        return {"documents": []}
    share_by_doc = {s.document_id: s for s in shares}
    docs = db.scalars(
        select(LegalDocument).where(LegalDocument.id.in_(list(share_by_doc.keys())))
    ).all()
    doc_by_id = {d.id: d for d in docs}
    startup_ids = {d.startup_id for d in docs if d.startup_id}
    founder_ids = {d.founder_id for d in docs}
    startups = (
        {s.id: s.name for s in db.scalars(select(Startup).where(Startup.id.in_(startup_ids))).all()}
        if startup_ids
        else {}
    )
    founders = (
        {p.user_id: p.display_name for p in db.scalars(select(FounderProfile).where(FounderProfile.user_id.in_(founder_ids))).all()}
        if founder_ids
        else {}
    )
    items = []
    for share in shares:
        doc = doc_by_id.get(share.document_id)
        if doc is None:
            continue
        item = _serialize_legal_doc(db, doc, include_shares=False)
        item["company_name"] = startups.get(doc.startup_id) if doc.startup_id else None
        item["founder_name"] = founders.get(doc.founder_id) or ""
        item["shared_at"] = share.created_at.isoformat() if share.created_at else None
        items.append(item)
    return {"documents": items}


@router.get("/investors/me/shared-legal-documents/{doc_id}/download")
def download_investor_shared_legal_document(
    doc_id: str,
    user: User = Depends(require_role("investor")),
    db: Session = Depends(get_db),
):
    if not _has_consent(db, user.id, "account_storage"):
        raise HTTPException(status_code=403, detail="Account processing consent is unavailable")
    share = db.scalar(
        select(LegalDocumentShare).where(
            LegalDocumentShare.document_id == doc_id,
            LegalDocumentShare.investor_id == user.id,
        )
    )
    if share is None:
        raise HTTPException(status_code=403, detail="You are not authorized to access this legal document.")
    doc = db.get(LegalDocument, doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Legal document not found.")
    path = resolve_upload_path(doc.storage_key)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Stored file not found.")
    _audit(db, doc.id, user.id, "downloaded", detail="investor_shared_download")
    db.commit()
    return FileResponse(path, media_type=doc.content_type, filename=doc.filename)


@router.get("/ml/status")
def ml_monitoring_status(user: User = Depends(current_user)):
    """Unified, honest monitoring snapshot keeping all three outputs strictly separated."""
    schema = get_model_feature_schema()
    meta: dict[str, Any] = {}
    meta_path = Path(settings.model_dir) / "model_metadata.json"
    if meta_path.exists():
        import json
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
    from ml.src.matching.ranker import WEIGHTS
    from ml.src.readiness.service import DEFAULT_EVIDENCE
    return {
        "outputs_separated": True,
        "funding_probability": {
            "available": bool(schema.get("available")),
            "model_version": meta.get("model_version"),
            "selected_model": meta.get("selected_model"),
            "horizon_days": meta.get("horizon_days"),
            "label_name": meta.get("label_name"),
            "synthetic": bool(meta.get("synthetic")),
            "data_notice": meta.get("data_notice"),
            "feature_count": len(schema.get("feature_columns") or []),
            "metrics": meta.get("metrics"),
        },
        "founder_readiness": {
            "output_type": "evidence_readiness",
            "is_prediction": False,
            "funding_probability_influenced": False,
            "required_items": list(DEFAULT_EVIDENCE),
        },
        "investor_compatibility": {
            "output_type": "rule_based_ranking",
            "is_prediction": False,
            "weights": WEIGHTS,
            "evaluation_status": "synthetic_fixture_only",
        },
        "fairness_audit": {
            "status": "not_computed",
            "reason": "Protected demographic attributes are excluded from model features and no real audit dataset is present.",
        },
    }
