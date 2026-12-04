import base64
import logging
from math import ceil
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from pymongo.errors import PyMongoError
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, current_user, hash_password, require_role, verify_password
from app.db.database import get_db
from app.db.mongo import DocumentStore
from app.models import (
    Consent, FounderProfile, FundingEvent, InvestorMatch, InvestorPreference,
    Notification, PitchDeck, PredictionJob, Startup, User,
)
from app.schemas.api import (
    AssistantQuestion, ConsentInput, FounderProfileInput, InvestorPreferenceInput,
    LoginRequest, RegisterRequest, StartupInput,
)
from app.services.storage import delete_upload, store_upload
from app.workers.tasks import score_startup
from ml.src.matching.ranker import rank_compatible_startups
from ml.src.labels.build_labels import load_label_definition
from ml.src.readiness.service import assess_readiness

router = APIRouter()
logger = logging.getLogger(__name__)
Db = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(current_user)]
Founder = Annotated[User, Depends(require_role("founder"))]
Investor = Annotated[User, Depends(require_role("investor"))]


def _startup_public(startup: Startup) -> dict:
    return {
        "startup_id": startup.id,
        "name": startup.name,
        "stage": startup.stage,
        "subsector": startup.subsector,
        "geography": startup.geography,
        "raise_amount": startup.raise_amount,
        "thesis": startup.thesis,
    }


def _has_consent(db: Session, user_id: str, purpose: str) -> bool:
    latest = db.scalar(
        select(Consent).where(Consent.user_id == user_id, Consent.purpose == purpose)
        .order_by(Consent.recorded_at.desc(), Consent.id.desc()).limit(1)
    )
    return latest is not None and latest.granted


def _require_consent(db: Session, user_id: str, purpose: str) -> None:
    if not _has_consent(db, user_id, purpose):
        raise HTTPException(status_code=403, detail=f"Active {purpose} consent is required")


@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Db):
    email = str(payload.email).lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="Account already exists")
    user = User(email=email, password_hash=hash_password(payload.password), role=payload.role)
    db.add(user)
    db.flush()
    db.add_all(
        Consent(user_id=user.id, purpose=consent.purpose, granted=consent.granted)
        for consent in payload.consents
    )
    if payload.role == "founder":
        db.add(FounderProfile(user_id=user.id))
    db.commit()
    return {"user_id": user.id, "role": user.role}


@router.post("/auth/token")
def login(payload: LoginRequest, db: Db):
    user = db.scalar(select(User).where(User.email == str(payload.email).lower()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return {
        "access_token": create_access_token(user),
        "token_type": "bearer",
        "role": user.role,
    }


@router.get("/founders/me/profile")
def get_founder_profile(user: Founder, db: Db):
    profile = db.get(FounderProfile, user.id)
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    return {
        "user_id": user.id,
        "display_name": profile.display_name if profile else "",
        "contact_data": profile.contact_data if profile else {},
        "startup": (
            _startup_public(startup) | {
                "thesis": startup.thesis,
                "profile_visibility": startup.profile_visibility,
                "evidence": startup.evidence,
            }
            if startup else None
        ),
    }


@router.put("/founders/me/profile")
def update_founder_profile(payload: FounderProfileInput, user: Founder, db: Db):
    _require_consent(db, user.id, "profile_storage")
    profile = db.get(FounderProfile, user.id)
    if profile is None:
        profile = FounderProfile(user_id=user.id)
        db.add(profile)
    profile.display_name = payload.display_name
    profile.contact_data = payload.contact_data
    db.commit()
    return {"user_id": user.id, "display_name": profile.display_name}


@router.post("/startups", status_code=status.HTTP_201_CREATED)
def create_startup(payload: StartupInput, user: Founder, db: Db):
    _require_consent(db, user.id, "profile_storage")
    if payload.profile_visibility == "public":
        _require_consent(db, user.id, "profile_discovery")
    if db.scalar(select(Startup).where(Startup.founder_id == user.id)):
        raise HTTPException(status_code=409, detail="A startup profile already exists")
    startup = Startup(founder_id=user.id, **payload.model_dump())
    db.add(startup)
    db.commit()
    return _startup_public(startup) | {"profile_visibility": startup.profile_visibility}


@router.put("/startups/me")
def update_startup(payload: StartupInput, user: Founder, db: Db):
    _require_consent(db, user.id, "profile_storage")
    if payload.profile_visibility == "public":
        _require_consent(db, user.id, "profile_discovery")
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    if startup is None:
        raise HTTPException(status_code=404, detail="Startup profile not found")
    for key, value in payload.model_dump().items():
        setattr(startup, key, value)
    db.commit()
    return _startup_public(startup) | {"profile_visibility": startup.profile_visibility}


@router.get("/startups/{startup_id}")
def get_startup(startup_id: str, user: CurrentUser, db: Db):
    startup = db.get(Startup, startup_id)
    if startup is None:
        raise HTTPException(status_code=404, detail="Startup not found")
    if startup.founder_id == user.id:
        return _startup_public(startup) | {"profile_visibility": startup.profile_visibility}
    if (
        user.role != "investor"
        or startup.profile_visibility != "public"
        or not _has_consent(db, startup.founder_id, "profile_discovery")
    ):
        raise HTTPException(status_code=404, detail="Startup not found")
    return _startup_public(startup)


@router.put("/investors/me/preferences")
def update_investor_preferences(payload: InvestorPreferenceInput, user: Investor, db: Db):
    _require_consent(db, user.id, "investor_matching")
    preference = db.get(InvestorPreference, user.id)
    if preference is None:
        preference = InvestorPreference(user_id=user.id)
        db.add(preference)
    for key, value in payload.model_dump().items():
        setattr(preference, key, value)
    db.commit()
    return payload.model_dump()


@router.get("/investors/me/preferences")
def get_investor_preferences(user: Investor, db: Db):
    preference = db.get(InvestorPreference, user.id)
    if preference is None:
        return {"stages": [], "subsectors": [], "geographies": [], "ticket_min": None,
                "ticket_max": None, "thesis_terms": []}
    return {key: getattr(preference, key) for key in (
        "stages", "subsectors", "geographies", "ticket_min", "ticket_max", "thesis_terms"
    )}


@router.get("/matches")
def get_matches(user: Investor, db: Db):
    _require_consent(db, user.id, "investor_matching")
    preference = db.get(InvestorPreference, user.id)
    if preference is None:
        raise HTTPException(status_code=409, detail="Investor preferences are required before matching")
    candidates = db.scalars(select(Startup).where(Startup.profile_visibility == "public")).all()
    candidates = [
        startup for startup in candidates
        if _has_consent(db, startup.founder_id, "profile_discovery")
    ]
    investor_data = {key: getattr(preference, key) for key in (
        "stages", "subsectors", "geographies", "ticket_min", "ticket_max", "thesis_terms"
    )}
    matches = rank_compatible_startups(investor_data, [
        _startup_public(startup) | {"startup_id": startup.id} for startup in candidates
    ])
    db.execute(delete(InvestorMatch).where(InvestorMatch.investor_id == user.id))
    db.add_all(
        InvestorMatch(
            investor_id=user.id,
            startup_id=match["startup_id"],
            compatibility_score=match["compatibility_score"],
            criteria=match["criteria"],
            reasons=match["reasons"],
        )
        for match in matches
    )
    db.commit()
    return {
        "output_type": "investor_compatibility_ranking",
        "disclaimer": "Compatibility is not the chance of receiving investment.",
        "matches": matches,
    }


@router.post("/pitch-decks", status_code=status.HTTP_201_CREATED)
async def upload_pitch_deck(user: Founder, db: Db, file: UploadFile = File(...)):
    _require_consent(db, user.id, "document_storage")
    filename = Path(file.filename or "upload").name
    content = await file.read(settings.max_upload_bytes + 1)
    try:
        storage_key, _ = store_upload(filename, file.content_type or "", content)
    except ValueError as error:
        raise HTTPException(status_code=415, detail=str(error))
    deck = PitchDeck(
        user_id=user.id, filename=filename, storage_key=storage_key,
        content_type=file.content_type or "", size_bytes=len(content),
    )
    db.add(deck)
    db.commit()
    return {"deck_id": deck.id, "status": deck.status, "filename": deck.filename}


@router.get("/pitch-decks/{deck_id}")
def get_pitch_deck(deck_id: str, user: CurrentUser, db: Db):
    deck = db.get(PitchDeck, deck_id)
    if deck is None or deck.user_id != user.id:
        raise HTTPException(status_code=404, detail="Pitch deck not found")
    return {
        "deck_id": deck.id, "status": deck.status, "filename": deck.filename,
        "content_type": deck.content_type, "size_bytes": deck.size_bytes,
    }


@router.post("/scores/predict", status_code=status.HTTP_202_ACCEPTED)
def predict(user: Founder, db: Db):
    _require_consent(db, user.id, "model_scoring")
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    if startup is None:
        raise HTTPException(status_code=409, detail="Create a startup profile before requesting a score")
    readiness = assess_readiness(startup.evidence)
    job = PredictionJob(user_id=user.id, startup_id=startup.id, status="queued")
    db.add(job)
    db.commit()
    horizon_days = int(load_label_definition()["horizon_days"])
    try:
        score_startup.delay(job.id)
    except Exception:
        logger.exception("Scoring queue submission failed")
        job.status = "failed"
        job.error_code = "QUEUE_UNAVAILABLE"
        db.commit()
        raise HTTPException(status_code=503, detail="Scoring queue is unavailable; retry later")
    return {
        "job_id": job.id,
        "status": job.status,
        "funding_probability": None,
        "funding_probability_status": "pending",
        "horizon_days": horizon_days,
        "horizon_months": ceil(horizon_days / 30.4375),
        "model_version": settings.model_version,
        "disclaimer": "Funding probability is an estimate, not a guarantee.",
        "founder_readiness": readiness,
    }


@router.get("/scores/jobs/{job_id}")
def get_score_job(job_id: str, user: CurrentUser, db: Db):
    job = db.get(PredictionJob, job_id)
    if job is None or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Scoring job not found")
    return {
        "job_id": job.id, "status": job.status, "result": job.result,
        "error_code": job.error_code,
        "disclaimer": "Funding probability is an estimate, not a guarantee.",
    }


@router.get("/notifications")
def list_notifications(user: CurrentUser, db: Db):
    items = db.scalars(select(Notification).where(Notification.user_id == user.id).order_by(Notification.created_at.desc())).all()
    return [{"id": item.id, "title": item.title, "body": item.body, "read": item.read,
             "created_at": item.created_at.isoformat()} for item in items]


@router.patch("/notifications/{notification_id}/read")
def mark_notification_read(notification_id: str, user: CurrentUser, db: Db):
    item = db.get(Notification, notification_id)
    if item is None or item.user_id != user.id:
        raise HTTPException(status_code=404, detail="Notification not found")
    item.read = True
    db.commit()
    return {"id": item.id, "read": item.read}


@router.post("/assistant/ask")
def ask_grounded_assistant(payload: AssistantQuestion, user: CurrentUser):
    del user
    question = payload.question.casefold()
    horizon_months = ceil(int(load_label_definition()["horizon_days"]) / 30.4375)
    answers = [
        (("probability", "funding estimate", "funding score"),
         f"Funding probability is a calibrated {horizon_months}-month estimate of a qualifying external equity event, not a guarantee. It is separate from readiness and investor compatibility.",
         "docs/model-card.md"),
        (("readiness", "evidence", "checklist"),
         "Founder readiness reports evidence completeness and verification status. It is not a prediction and does not change funding probability.",
         "ml/src/readiness/service.py"),
        (("compatibility", "matches", "investor"),
         "Investor compatibility ranks eligible profiles using stated stage, subsector, geography, ticket size, and thesis preferences. It is not the chance of receiving investment.",
         "ml/src/matching/ranker.py"),
        (("privacy", "consent", "erase", "export"),
         "Purpose-specific consent can be granted or withdrawn. Data export and account erasure cover relational records, document-store artifacts, and uploaded files; cross-store operations can partially fail and report an error.",
         "docs/architecture.md"),
    ]
    for terms, answer, citation in answers:
        if any(term in question for term in terms):
            return {"answer": answer, "citations": [citation], "grounding_status": "attributable_platform_policy"}
    return {
        "answer": "No attributable platform data answers that question. Market facts, funding outcomes, and investment advice are not inferred.",
        "citations": [],
        "grounding_status": "insufficient_attributable_data",
    }


@router.post("/consents", status_code=status.HTTP_201_CREATED)
def grant_consent(payload: ConsentInput, user: CurrentUser, db: Db):
    consent = Consent(user_id=user.id, purpose=payload.purpose, granted=payload.granted)
    db.add(consent)
    db.commit()
    return {"consent_id": consent.id, "purpose": consent.purpose, "granted": consent.granted}


@router.get("/consents")
def list_consents(user: CurrentUser, db: Db):
    events = db.scalars(
        select(Consent).where(Consent.user_id == user.id)
        .order_by(Consent.recorded_at.desc(), Consent.id.desc())
    ).all()
    latest = {}
    for event in events:
        latest.setdefault(event.purpose, {
            "purpose": event.purpose, "granted": event.granted,
            "recorded_at": event.recorded_at.isoformat(),
        })
    return list(latest.values())


@router.delete("/consents/{purpose}")
def withdraw_consent(purpose: str, user: CurrentUser, db: Db):
    if len(purpose) > 80 or not purpose.replace("-", "").replace("_", "").replace(".", "").isalnum():
        raise HTTPException(status_code=422, detail="Invalid consent purpose")
    consent = Consent(user_id=user.id, purpose=purpose, granted=False)
    db.add(consent)
    db.commit()
    return {"purpose": purpose, "granted": False}


def _document_store():
    try:
        store = DocumentStore()
    except (PyMongoError, RuntimeError) as error:
        logger.exception("Document store connection or index setup failed")
        raise HTTPException(status_code=503, detail="Document store is unavailable") from error
    try:
        yield store
    finally:
        store.close()


DocumentStoreDependency = Annotated[DocumentStore, Depends(_document_store)]


@router.get("/privacy/export")
def export_data(user: CurrentUser, db: Db, documents: DocumentStoreDependency):
    try:
        profile = db.get(FounderProfile, user.id)
        startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
        preferences = db.get(InvestorPreference, user.id)
        funding_events = db.scalars(
            select(FundingEvent).join(Startup, FundingEvent.startup_id == Startup.id)
            .where(Startup.founder_id == user.id)
        ).all()
        matches = db.scalars(select(InvestorMatch).where(InvestorMatch.investor_id == user.id)).all()
        decks = db.scalars(select(PitchDeck).where(PitchDeck.user_id == user.id)).all()
        files = []
        for deck in decks:
            path = Path(settings.upload_dir).resolve() / deck.storage_key
            files.append({
                "filename": deck.filename,
                "content_base64": base64.b64encode(path.read_bytes()).decode() if path.exists() else None,
            })
        return {
            "user": {"id": user.id, "email": user.email, "role": user.role},
            "founder_profile": None if profile is None else {
                "display_name": profile.display_name, "contact_data": profile.contact_data,
            },
            "startup": None if startup is None else _startup_public(startup) | {"evidence": startup.evidence},
            "investor_preferences": None if preferences is None else {
                key: getattr(preferences, key) for key in (
                    "stages", "subsectors", "geographies", "ticket_min", "ticket_max", "thesis_terms"
                )
            },
            "funding_events": [{
                "amount": event.amount, "currency": event.currency, "instrument": event.instrument,
                "announced_at": event.announced_at.isoformat(), "source": event.source,
                "verification_status": event.verification_status,
            } for event in funding_events],
            "investor_matches": [{
                "startup_id": match.startup_id, "compatibility_score": match.compatibility_score,
                "criteria": match.criteria, "reasons": match.reasons,
                "computed_at": match.computed_at.isoformat(),
            } for match in matches],
            "consents": [{"purpose": item.purpose, "granted": item.granted} for item in db.scalars(
                select(Consent).where(Consent.user_id == user.id)
            ).all()],
            "prediction_jobs": [{"status": job.status, "result": job.result} for job in db.scalars(
                select(PredictionJob).where(PredictionJob.user_id == user.id)
            ).all()],
            "notifications": [{"title": item.title, "body": item.body, "read": item.read} for item in db.scalars(
                select(Notification).where(Notification.user_id == user.id)
            ).all()],
            "pitch_deck_files": files,
            "document_store": documents.find_user_documents(user.id),
        }
    except Exception as error:
        logger.exception("Data export failed because a dependent store was unavailable")
        raise HTTPException(status_code=503, detail="Data export is incomplete; retry after dependent stores recover") from error


@router.delete("/privacy/account", status_code=status.HTTP_204_NO_CONTENT)
def erase_account(user: CurrentUser, db: Db, documents: DocumentStoreDependency):
    try:
        decks = db.scalars(select(PitchDeck).where(PitchDeck.user_id == user.id)).all()
        documents.erase_user_documents(user.id)
        for deck in decks:
            delete_upload(deck.storage_key)
    except Exception as error:
        logger.exception("Account erasure failed before relational commit")
        raise HTTPException(status_code=503, detail="Erasure is incomplete; retry after dependent stores recover") from error
    try:
        for model in (Consent, PredictionJob, PitchDeck, Notification):
            db.execute(delete(model).where(model.user_id == user.id))
        db.delete(user)
        db.commit()
    except Exception as error:
        db.rollback()
        logger.exception("Relational account erasure failed after dependent-store operations")
        raise HTTPException(status_code=503, detail="Erasure is incomplete; retry after dependent stores recover") from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)
