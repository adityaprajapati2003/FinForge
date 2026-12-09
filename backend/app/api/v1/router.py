import base64
import logging
from datetime import datetime, timezone
from math import ceil
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status
from pymongo.errors import PyMongoError
from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, current_user, hash_password, require_role, verify_password
from app.db.database import get_db
from app.db.mongo import DocumentStore
from app.models import (
    Consent, FounderProfile, FundingEvent, InvestorCompanyData, InvestorMatch,
    InvestorPreference, InvestorProfile, Notification, PitchDeck, PredictionJob,
    Startup, StartupIdeaDocument, SupportTicket, User,
)
from app.schemas.api import (
    AssistantQuestion, ChangePasswordInput, ConsentInput, FounderProfileInput,
    InvestorPreferenceInput, InvestorProfileInput, LoginRequest, RegisterRequest,
    StartupInput, SupportTicketInput,
)
from app.services.ai_agent import (
    AIProviderRequestError,
    AIProviderUnavailableError,
    answer_investor_question,
    answer_with_configured_provider_for_founder,
    get_ai_provider_status,
)
from app.services.investor_analysis import (
    analyze_company_data,
    parse_sales_csv,
    parse_testimonials,
)
from app.services.storage import (
    delete_upload,
    sanitize_filename,
    store_company_source,
    store_pdf_upload,
    store_upload,
)
from app.workers.tasks import score_startup
from ml.src.matching.ranker import rank_compatible_startups
from ml.src.labels.build_labels import load_label_definition
from ml.src.readiness.service import assess_readiness

router = APIRouter()
logger = logging.getLogger(__name__)
FOUNDER_DEFAULT_CONSENT_PURPOSES = (
    "profile_storage",
    "profile_discovery",
    "model_scoring",
    "document_storage",
)
Db = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(current_user)]
Founder = Annotated[User, Depends(require_role("founder"))]
Investor = Annotated[User, Depends(require_role("investor"))]


def _require_company_data_consent(db: Session, user_id: str) -> None:
    _require_consent(db, user_id, "company_data_storage")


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
    consent_records = [
        Consent(user_id=user.id, purpose=consent.purpose, granted=consent.granted)
        for consent in payload.consents
    ]
    explicit_purposes = {consent.purpose for consent in payload.consents}
    if user.role == "founder":
        consent_records.extend(
            Consent(user_id=user.id, purpose=purpose, granted=True)
            for purpose in FOUNDER_DEFAULT_CONSENT_PURPOSES
            if purpose not in explicit_purposes
        )
    db.add_all(consent_records)
    if payload.role == "founder":
        db.add(FounderProfile(user_id=user.id))
    else:
        db.add(InvestorProfile(user_id=user.id))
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


@router.get("/auth/me")
def get_me(user: CurrentUser):
    return {"user_id": user.id, "email": user.email, "role": user.role}


@router.put("/auth/password")
def change_password(payload: ChangePasswordInput, user: CurrentUser, db: Db):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=401, detail="Current password is incorrect")
    if payload.current_password == payload.new_password:
        raise HTTPException(status_code=422, detail="New password must be different")
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"updated": True}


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


@router.get("/investors/me/profile")
def get_investor_profile(user: Investor, db: Db):
    profile = db.get(InvestorProfile, user.id)
    return {
        "user_id": user.id,
        "email": user.email,
        "display_name": profile.display_name if profile else "",
        "contact_data": profile.contact_data if profile else {},
        "email_change_enabled": False,
    }


@router.put("/investors/me/profile")
def update_investor_profile(payload: InvestorProfileInput, user: Investor, db: Db):
    _require_consent(db, user.id, "account_storage")
    profile = db.get(InvestorProfile, user.id)
    if profile is None:
        profile = InvestorProfile(user_id=user.id)
        db.add(profile)
    profile.display_name = payload.display_name
    profile.contact_data = payload.contact_data
    db.commit()
    return {
        "user_id": user.id,
        "email": user.email,
        "display_name": profile.display_name,
        "contact_data": profile.contact_data,
        "email_change_enabled": False,
    }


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
    startup_by_id = {startup.id: startup for startup in candidates}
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
    enriched_matches = [
        match | (
            {
                "name": startup_by_id[match["startup_id"]].name,
                "stage": startup_by_id[match["startup_id"]].stage,
                "subsector": startup_by_id[match["startup_id"]].subsector,
                "geography": startup_by_id[match["startup_id"]].geography,
                "raise_amount": startup_by_id[match["startup_id"]].raise_amount,
            }
            if match["startup_id"] in startup_by_id
            else {}
        )
        for match in matches
    ]
    return {
        "output_type": "investor_compatibility_ranking",
        "disclaimer": "Compatibility is not the chance of receiving investment.",
        "matches": enriched_matches,
    }


@router.get("/founders/me/investor-matches")
def get_founder_investor_matches(user: Founder, db: Db):
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    if startup is None:
        raise HTTPException(status_code=409, detail="Create a startup profile before finding investors")
    if (
        startup.profile_visibility != "public"
        or not _has_consent(db, user.id, "profile_discovery")
    ):
        raise HTTPException(
            status_code=403,
            detail="Make your startup discoverable and grant profile discovery consent before finding investors",
        )

    eligible_startups = [_startup_public(startup) | {"startup_id": startup.id}]
    investors = db.scalars(select(User).where(User.role == "investor")).all()
    matches = []
    for investor in investors:
        if not (
            _has_consent(db, investor.id, "investor_matching")
            and _has_consent(db, investor.id, "investor_discovery")
        ):
            continue
        preference = db.get(InvestorPreference, investor.id)
        if preference is None:
            continue
        investor_preferences = {
            key: getattr(preference, key)
            for key in ("stages", "subsectors", "geographies", "ticket_min", "ticket_max", "thesis_terms")
        }
        for key in ("stages", "subsectors", "geographies", "thesis_terms"):
            investor_preferences[key] = investor_preferences[key] or []
        if not any((
            investor_preferences["stages"],
            investor_preferences["subsectors"],
            investor_preferences["geographies"],
            investor_preferences["ticket_min"] is not None,
            investor_preferences["ticket_max"] is not None,
            investor_preferences["thesis_terms"],
        )):
            continue
        ranked = rank_compatible_startups(investor_preferences, eligible_startups)
        if not ranked:
            continue
        profile = db.get(InvestorProfile, investor.id)
        matches.append({
            "name": profile.display_name if profile and profile.display_name else "Investor on FinForge",
            "organization": (profile.contact_data or {}).get("organization", "") if profile else "",
            "preferences": {
                "stages": investor_preferences["stages"],
                "subsectors": investor_preferences["subsectors"],
                "geographies": investor_preferences["geographies"],
                "ticket_min": investor_preferences["ticket_min"],
                "ticket_max": investor_preferences["ticket_max"],
            },
            "compatibility_score": ranked[0]["compatibility_score"],
            "reasons": ranked[0]["reasons"],
            "criteria": ranked[0]["criteria"],
        })
    matches.sort(key=lambda item: (-item["compatibility_score"], item["name"].casefold()))
    return {
        "output_type": "founder_investor_compatibility_ranking",
        "disclaimer": (
            "Compatibility reflects consented thesis overlap only. It is not investment likelihood, "
            "and investor contact details are not shared."
        ),
        "matches": [{"rank": index + 1, **match} for index, match in enumerate(matches)],
    }


@router.get("/pitch-decks")
def list_pitch_decks(user: Founder, db: Db):
    decks = db.scalars(select(PitchDeck).where(PitchDeck.user_id == user.id)).all()
    return [
        {
            "deck_id": deck.id,
            "filename": deck.filename,
            "content_type": deck.content_type,
            "size_bytes": deck.size_bytes,
            "status": deck.status,
        }
        for deck in decks
    ]


@router.post("/pitch-decks", status_code=status.HTTP_201_CREATED)
async def upload_pitch_deck(user: Founder, db: Db, file: UploadFile = File(...)):
    _require_consent(db, user.id, "document_storage")
    filename = sanitize_filename(file.filename or "upload", "upload")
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
    return {"deck_id": deck.id, "status": deck.status, "filename": deck.filename, "size_bytes": deck.size_bytes}


@router.get("/pitch-decks/{deck_id}")
def get_pitch_deck(deck_id: str, user: CurrentUser, db: Db):
    deck = db.get(PitchDeck, deck_id)
    if deck is None or deck.user_id != user.id:
        raise HTTPException(status_code=404, detail="Pitch deck not found")
    return {
        "deck_id": deck.id, "status": deck.status, "filename": deck.filename,
        "content_type": deck.content_type, "size_bytes": deck.size_bytes,
    }


@router.delete("/pitch-decks/{deck_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_pitch_deck(deck_id: str, user: Founder, db: Db):
    deck = db.get(PitchDeck, deck_id)
    if deck is None or deck.user_id != user.id:
        raise HTTPException(status_code=404, detail="Pitch deck not found")
    storage_key = deck.storage_key
    db.delete(deck)
    db.commit()
    delete_upload(storage_key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/founders/me/startup-idea")
def get_startup_idea_document(user: Founder, db: Db):
    document = db.get(StartupIdeaDocument, user.id)
    if document is None:
        return {"available": False}
    return {
        "available": True,
        "filename": document.filename,
        "content_type": document.content_type,
        "size_bytes": document.size_bytes,
        "uploaded_at": document.uploaded_at.isoformat(),
    }


@router.post("/founders/me/startup-idea", status_code=status.HTTP_201_CREATED)
async def upload_startup_idea_document(user: Founder, db: Db, file: UploadFile = File(...)):
    _require_consent(db, user.id, "document_storage")
    filename = sanitize_filename(file.filename or "startup-idea.pdf", "startup-idea.pdf")
    content = await file.read(settings.max_upload_bytes + 1)
    try:
        storage_key, _ = store_pdf_upload(filename, file.content_type or "", content)
    except ValueError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error

    document = db.get(StartupIdeaDocument, user.id)
    previous_key = document.storage_key if document else None
    if document is None:
        document = StartupIdeaDocument(user_id=user.id)
        db.add(document)
    document.filename = filename
    document.storage_key = storage_key
    document.content_type = file.content_type or ""
    document.size_bytes = len(content)
    document.uploaded_at = datetime.now(timezone.utc)
    try:
        db.commit()
    except SQLAlchemyError as error:
        db.rollback()
        delete_upload(storage_key)
        logger.exception("Startup idea PDF metadata could not be saved")
        raise HTTPException(status_code=503, detail="Startup idea PDF could not be saved") from error
    if previous_key:
        delete_upload(previous_key)
    return {
        "available": True,
        "filename": document.filename,
        "content_type": document.content_type,
        "size_bytes": document.size_bytes,
        "uploaded_at": document.uploaded_at.isoformat(),
    }


@router.delete("/founders/me/startup-idea", status_code=status.HTTP_204_NO_CONTENT)
def delete_startup_idea_document(user: Founder, db: Db):
    document = db.get(StartupIdeaDocument, user.id)
    if document is None:
        raise HTTPException(status_code=404, detail="Startup idea PDF not found")
    storage_key = document.storage_key
    db.delete(document)
    db.commit()
    delete_upload(storage_key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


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


@router.get("/ai/status")
def ai_provider_status(user: CurrentUser):
    del user
    return get_ai_provider_status()


@router.post("/assistant/ask")
def ask_grounded_assistant(payload: AssistantQuestion, user: CurrentUser, db: Db):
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
            return {
                "answer": answer,
                "citations": [citation],
                "grounding_status": "attributable_platform_policy",
                "ai_available": get_ai_provider_status()["configured"],
            }
    if user.role == "founder" and get_ai_provider_status()["configured"]:
        profile = db.get(FounderProfile, user.id)
        startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
        readiness = assess_readiness(startup.evidence) if startup else None
        decks = db.scalars(select(PitchDeck).where(PitchDeck.user_id == user.id)).all()
        try:
            return answer_with_configured_provider_for_founder(
                payload.question, profile, startup, readiness, decks
            )
        except AIProviderRequestError as error:
            raise HTTPException(status_code=503, detail=str(error)) from error
    return {
        "answer": "No attributable platform data answers that question. Market facts, funding outcomes, and investment advice are not inferred.",
        "citations": [],
        "grounding_status": "insufficient_attributable_data",
        "ai_available": False,
    }


@router.post("/consents", status_code=status.HTTP_201_CREATED)
def grant_consent(payload: ConsentInput, user: CurrentUser, db: Db):
    consent = Consent(user_id=user.id, purpose=payload.purpose, granted=payload.granted)
    db.add(consent)
    db.commit()
    return {"consent_id": consent.id, "purpose": consent.purpose, "granted": consent.granted}


@router.get("/consents")
def list_consents(user: CurrentUser, db: Db):
    if user.role == "founder":
        saved_purposes = set(db.scalars(
            select(Consent.purpose).where(
                Consent.user_id == user.id,
                Consent.purpose.in_(FOUNDER_DEFAULT_CONSENT_PURPOSES),
            )
        ).all())
        missing_purposes = set(FOUNDER_DEFAULT_CONSENT_PURPOSES) - saved_purposes
        if missing_purposes:
            db.add_all(
                Consent(user_id=user.id, purpose=purpose, granted=True)
                for purpose in FOUNDER_DEFAULT_CONSENT_PURPOSES
                if purpose in missing_purposes
            )
            db.commit()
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


def _company_dataset(
    documents: DocumentStore, user_id: str, dataset_type: str
) -> dict | None:
    try:
        return documents.find_company_dataset(user_id, dataset_type)
    except PyMongoError as error:
        logger.exception("Company data lookup failed")
        raise HTTPException(status_code=503, detail="Company data is temporarily unavailable") from error


def _save_company_dataset(
    documents: DocumentStore, user_id: str, dataset_type: str, document: dict
) -> None:
    try:
        documents.replace_company_dataset(user_id, dataset_type, document)
    except PyMongoError as error:
        logger.exception("Company data update failed")
        raise HTTPException(status_code=503, detail="Company data could not be saved") from error


def _company_dataset_public(dataset: dict | None, data_key: str) -> dict | None:
    if dataset is None:
        return None
    data = dataset.get(data_key, [])
    return {
        "filename": dataset["filename"],
        "uploaded_at": dataset["uploaded_at"],
        data_key: data,
        "record_count": len(data),
    }


@router.get("/investors/me/company-data")
def get_investor_company_data(
    user: Investor, db: Db, documents: DocumentStoreDependency
):
    company = db.get(InvestorCompanyData, user.id)
    details_available = bool(
        company and (Path(settings.upload_dir).resolve() / company.storage_key).is_file()
    )
    sales = _company_dataset(documents, user.id, "sales")
    testimonials = _company_dataset(documents, user.id, "testimonials")
    return {
        "company_details": None if company is None else {
            "company_name": company.company_name,
            "filename": company.details_filename,
            "size_bytes": company.size_bytes,
            "uploaded_at": company.uploaded_at.isoformat(),
            "available": details_available,
        },
        "sales": _company_dataset_public(sales, "rows"),
        "testimonials": _company_dataset_public(testimonials, "items"),
        "dashboard_enabled": details_available,
        "analysis_ready": bool(
            details_available
            and sales
            and len(sales.get("rows", [])) >= 2
            and testimonials
            and testimonials.get("items")
        ),
    }


@router.post("/investors/me/company-details", status_code=status.HTTP_201_CREATED)
async def upload_investor_company_details(
    user: Investor,
    db: Db,
    company_name: Annotated[str, Form(min_length=1, max_length=160)],
    file: UploadFile = File(...),
):
    _require_company_data_consent(db, user.id)
    if not company_name.strip():
        raise HTTPException(status_code=422, detail="Company name is required")
    filename = sanitize_filename(file.filename or "company-details.pdf", "company-details.pdf")
    content = await file.read(settings.max_upload_bytes + 1)
    try:
        storage_key, _ = store_pdf_upload(filename, file.content_type or "", content)
    except ValueError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error

    record = db.get(InvestorCompanyData, user.id)
    previous_key = record.storage_key if record else None
    if record is None:
        record = InvestorCompanyData(user_id=user.id)
        db.add(record)
    record.company_name = company_name.strip()
    record.details_filename = filename
    record.storage_key = storage_key
    record.size_bytes = len(content)
    record.uploaded_at = datetime.now(timezone.utc)
    try:
        db.commit()
    except SQLAlchemyError as error:
        db.rollback()
        delete_upload(storage_key)
        logger.exception("Investor company details metadata could not be saved")
        raise HTTPException(status_code=503, detail="Company details could not be saved") from error
    if previous_key and previous_key != storage_key:
        delete_upload(previous_key)
    return {
        "company_name": record.company_name,
        "filename": record.details_filename,
        "size_bytes": record.size_bytes,
        "uploaded_at": record.uploaded_at.isoformat(),
        "available": True,
    }


@router.delete("/investors/me/company-details", status_code=status.HTTP_204_NO_CONTENT)
def delete_investor_company_details(user: Investor, db: Db):
    _require_company_data_consent(db, user.id)
    record = db.get(InvestorCompanyData, user.id)
    if record is None:
        raise HTTPException(status_code=404, detail="Company details PDF not found")
    storage_key = record.storage_key
    db.delete(record)
    db.commit()
    delete_upload(storage_key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/investors/me/company-sales", status_code=status.HTTP_201_CREATED)
async def upload_investor_sales(
    user: Investor, db: Db, documents: DocumentStoreDependency, file: UploadFile = File(...)
):
    _require_company_data_consent(db, user.id)
    old_dataset = _company_dataset(documents, user.id, "sales")
    filename = sanitize_filename(file.filename or "sales.csv", "sales.csv")
    content = await file.read(settings.max_upload_bytes + 1)
    try:
        rows = parse_sales_csv(content)
        storage_key, _ = store_company_source(filename, file.content_type or "", content)
    except ValueError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    document = {
        "filename": filename,
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
        "storage_key": storage_key,
        "rows": rows,
    }
    try:
        _save_company_dataset(documents, user.id, "sales", document)
    except HTTPException:
        delete_upload(storage_key)
        raise
    if old_dataset and old_dataset.get("storage_key"):
        delete_upload(old_dataset["storage_key"])
    return {"filename": filename, "record_count": len(rows)}


@router.delete("/investors/me/company-sales", status_code=status.HTTP_204_NO_CONTENT)
def delete_investor_sales(
    user: Investor, db: Db, documents: DocumentStoreDependency
):
    _require_company_data_consent(db, user.id)
    old_dataset = _company_dataset(documents, user.id, "sales")
    if old_dataset is None:
        raise HTTPException(status_code=404, detail="Sales dataset not found")
    try:
        documents.delete_company_dataset(user.id, "sales")
    except PyMongoError as error:
        logger.exception("Investor sales dataset deletion failed")
        raise HTTPException(status_code=503, detail="Sales dataset could not be deleted") from error
    if old_dataset.get("storage_key"):
        delete_upload(old_dataset["storage_key"])
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/investors/me/company-testimonials", status_code=status.HTTP_201_CREATED)
async def upload_investor_testimonials(
    user: Investor, db: Db, documents: DocumentStoreDependency, file: UploadFile = File(...)
):
    _require_company_data_consent(db, user.id)
    old_dataset = _company_dataset(documents, user.id, "testimonials")
    filename = sanitize_filename(file.filename or "testimonials.txt", "testimonials.txt")
    content = await file.read(settings.max_upload_bytes + 1)
    try:
        items = parse_testimonials(content, filename)
        storage_key, _ = store_company_source(filename, file.content_type or "", content)
    except ValueError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    document = {
        "filename": filename,
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
        "storage_key": storage_key,
        "items": items,
    }
    try:
        _save_company_dataset(documents, user.id, "testimonials", document)
    except HTTPException:
        delete_upload(storage_key)
        raise
    if old_dataset and old_dataset.get("storage_key"):
        delete_upload(old_dataset["storage_key"])
    return {"filename": filename, "record_count": len(items)}


@router.delete("/investors/me/company-testimonials", status_code=status.HTTP_204_NO_CONTENT)
def delete_investor_testimonials(
    user: Investor, db: Db, documents: DocumentStoreDependency
):
    _require_company_data_consent(db, user.id)
    old_dataset = _company_dataset(documents, user.id, "testimonials")
    if old_dataset is None:
        raise HTTPException(status_code=404, detail="Testimonials dataset not found")
    try:
        documents.delete_company_dataset(user.id, "testimonials")
    except PyMongoError as error:
        logger.exception("Investor testimonials dataset deletion failed")
        raise HTTPException(status_code=503, detail="Testimonials dataset could not be deleted") from error
    if old_dataset.get("storage_key"):
        delete_upload(old_dataset["storage_key"])
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/founders/me/company-data")
def get_founder_company_data(user: Founder, documents: DocumentStoreDependency):
    sales = _company_dataset(documents, user.id, "founder_sales")
    testimonials = _company_dataset(documents, user.id, "founder_testimonials")
    return {
        "sales": _company_dataset_public(sales, "rows"),
        "testimonials": _company_dataset_public(testimonials, "items"),
    }


@router.post("/founders/me/company-sales", status_code=status.HTTP_201_CREATED)
async def upload_founder_sales(
    user: Founder, db: Db, documents: DocumentStoreDependency, file: UploadFile = File(...)
):
    _require_consent(db, user.id, "document_storage")
    old_dataset = _company_dataset(documents, user.id, "founder_sales")
    filename = sanitize_filename(file.filename or "sales.csv", "sales.csv")
    content = await file.read(settings.max_upload_bytes + 1)
    try:
        rows = parse_sales_csv(content)
        storage_key, _ = store_company_source(filename, file.content_type or "", content)
    except ValueError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    dataset = {
        "filename": filename,
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
        "storage_key": storage_key,
        "rows": rows,
    }
    try:
        _save_company_dataset(documents, user.id, "founder_sales", dataset)
    except HTTPException:
        delete_upload(storage_key)
        raise
    if old_dataset and old_dataset.get("storage_key"):
        delete_upload(old_dataset["storage_key"])
    return {"filename": filename, "record_count": len(rows)}


@router.delete("/founders/me/company-sales", status_code=status.HTTP_204_NO_CONTENT)
def delete_founder_sales(
    user: Founder, db: Db, documents: DocumentStoreDependency
):
    _require_consent(db, user.id, "document_storage")
    old_dataset = _company_dataset(documents, user.id, "founder_sales")
    if old_dataset is None:
        raise HTTPException(status_code=404, detail="Sales dataset not found")
    try:
        documents.delete_company_dataset(user.id, "founder_sales")
    except PyMongoError as error:
        logger.exception("Founder sales dataset deletion failed")
        raise HTTPException(status_code=503, detail="Sales dataset could not be deleted") from error
    if old_dataset.get("storage_key"):
        delete_upload(old_dataset["storage_key"])
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/founders/me/company-testimonials", status_code=status.HTTP_201_CREATED)
async def upload_founder_testimonials(
    user: Founder, db: Db, documents: DocumentStoreDependency, file: UploadFile = File(...)
):
    _require_consent(db, user.id, "document_storage")
    old_dataset = _company_dataset(documents, user.id, "founder_testimonials")
    filename = sanitize_filename(file.filename or "testimonials.csv", "testimonials.csv")
    content = await file.read(settings.max_upload_bytes + 1)
    try:
        items = parse_testimonials(content, filename)
        storage_key, _ = store_company_source(filename, file.content_type or "", content)
    except ValueError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    dataset = {
        "filename": filename,
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
        "storage_key": storage_key,
        "items": items,
    }
    try:
        _save_company_dataset(documents, user.id, "founder_testimonials", dataset)
    except HTTPException:
        delete_upload(storage_key)
        raise
    if old_dataset and old_dataset.get("storage_key"):
        delete_upload(old_dataset["storage_key"])
    return {"filename": filename, "record_count": len(items)}


@router.delete("/founders/me/company-testimonials", status_code=status.HTTP_204_NO_CONTENT)
def delete_founder_testimonials(
    user: Founder, db: Db, documents: DocumentStoreDependency
):
    _require_consent(db, user.id, "document_storage")
    old_dataset = _company_dataset(documents, user.id, "founder_testimonials")
    if old_dataset is None:
        raise HTTPException(status_code=404, detail="Testimonials dataset not found")
    try:
        documents.delete_company_dataset(user.id, "founder_testimonials")
    except PyMongoError as error:
        logger.exception("Founder testimonials dataset deletion failed")
        raise HTTPException(status_code=503, detail="Testimonials dataset could not be deleted") from error
    if old_dataset.get("storage_key"):
        delete_upload(old_dataset["storage_key"])
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/investors/me/fundability")
def get_investor_fundability(
    user: Investor, db: Db, documents: DocumentStoreDependency
):
    _require_company_data_consent(db, user.id)
    company = db.get(InvestorCompanyData, user.id)
    details_available = bool(
        company and (Path(settings.upload_dir).resolve() / company.storage_key).is_file()
    )
    sales = _company_dataset(documents, user.id, "sales")
    testimonials = _company_dataset(documents, user.id, "testimonials")
    analysis = analyze_company_data(
        sales, testimonials, company_details_available=details_available
    )
    if not details_available:
        analysis["recommendations"].insert(
            0, "Upload the required company details PDF to unlock the investor dashboard."
        )
    return {
        "company_name": company.company_name if details_available else None,
        **analysis,
    }


@router.post("/investors/me/assistant/ask")
def ask_investor_agent(
    payload: AssistantQuestion, user: Investor, db: Db, documents: DocumentStoreDependency
):
    _require_company_data_consent(db, user.id)
    company = db.get(InvestorCompanyData, user.id)
    details_available = bool(
        company and (Path(settings.upload_dir).resolve() / company.storage_key).is_file()
    )
    sales = _company_dataset(documents, user.id, "sales")
    testimonials = _company_dataset(documents, user.id, "testimonials")
    analysis = analyze_company_data(
        sales, testimonials, company_details_available=details_available
    )
    try:
        return answer_investor_question(
            payload.question,
            company if details_available else None,
            sales,
            testimonials,
            analysis,
        )
    except (AIProviderUnavailableError, AIProviderRequestError) as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


@router.get("/support/tickets")
def list_support_tickets(user: CurrentUser, db: Db):
    tickets = db.scalars(
        select(SupportTicket)
        .where(SupportTicket.user_id == user.id)
        .order_by(SupportTicket.created_at.desc())
    ).all()
    return [
        {
            "id": ticket.id,
            "category": ticket.category,
            "subject": ticket.subject,
            "description": ticket.description,
            "context_page": ticket.context_page,
            "status": ticket.status,
            "created_at": ticket.created_at.isoformat(),
        }
        for ticket in tickets
    ]


@router.post("/support/tickets", status_code=status.HTTP_201_CREATED)
def create_support_ticket(payload: SupportTicketInput, user: CurrentUser, db: Db):
    ticket = SupportTicket(
        user_id=user.id,
        category=payload.category,
        subject=payload.subject,
        description=payload.description,
        context_page=payload.context_page,
        status="open",
    )
    db.add(ticket)
    db.add(
        Notification(
            user_id=user.id,
            title=f"Support ticket recorded: {payload.subject}",
            body=f"Category: {payload.category}. Status: open.",
        )
    )
    db.commit()
    return {
        "id": ticket.id,
        "category": ticket.category,
        "subject": ticket.subject,
        "description": ticket.description,
        "context_page": ticket.context_page,
        "status": ticket.status,
        "created_at": ticket.created_at.isoformat(),
    }


@router.get("/privacy/export")
def export_data(user: CurrentUser, db: Db, documents: DocumentStoreDependency):
    try:
        profile = db.get(FounderProfile, user.id)
        investor_profile = db.get(InvestorProfile, user.id)
        investor_company = db.get(InvestorCompanyData, user.id)
        startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
        preferences = db.get(InvestorPreference, user.id)
        startup_idea = db.get(StartupIdeaDocument, user.id)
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
        startup_idea_path = (
            Path(settings.upload_dir).resolve() / startup_idea.storage_key
            if startup_idea else None
        )
        startup_idea_file = None if startup_idea is None else {
            "filename": startup_idea.filename,
            "content_base64": (
                base64.b64encode(startup_idea_path.read_bytes()).decode()
                if startup_idea_path and startup_idea_path.exists() else None
            ),
        }
        company_details_path = (
            Path(settings.upload_dir).resolve() / investor_company.storage_key
            if investor_company else None
        )
        company_source_files = []
        company_documents = documents.find_user_documents(user.id)
        for document in company_documents:
            storage_key = document.get("storage_key")
            if document.get("dataset_type") in {
                "sales", "testimonials", "founder_sales", "founder_testimonials"
            } and storage_key:
                path = Path(settings.upload_dir).resolve() / storage_key
                company_source_files.append({
                    "filename": document.get("filename"),
                    "content_base64": (
                        base64.b64encode(path.read_bytes()).decode() if path.exists() else None
                    ),
                })
        return {
            "user": {"id": user.id, "email": user.email, "role": user.role},
            "founder_profile": None if profile is None else {
                "display_name": profile.display_name, "contact_data": profile.contact_data,
            },
            "investor_profile": None if investor_profile is None else {
                "display_name": investor_profile.display_name,
                "contact_data": investor_profile.contact_data,
            },
            "investor_company": None if investor_company is None else {
                "company_name": investor_company.company_name,
                "details_filename": investor_company.details_filename,
                "content_base64": (
                    base64.b64encode(company_details_path.read_bytes()).decode()
                    if company_details_path and company_details_path.exists() else None
                ),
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
            "support_tickets": [
                {
                    "id": item.id,
                    "category": item.category,
                    "subject": item.subject,
                    "description": item.description,
                    "status": item.status,
                    "created_at": item.created_at.isoformat(),
                }
                for item in db.scalars(
                    select(SupportTicket).where(SupportTicket.user_id == user.id)
                ).all()
            ],
            "pitch_deck_files": files,
            "startup_idea_file": startup_idea_file,
            "company_source_files": company_source_files,
            "document_store": company_documents,
        }
    except Exception as error:
        logger.exception("Data export failed because a dependent store was unavailable")
        raise HTTPException(status_code=503, detail="Data export is incomplete; retry after dependent stores recover") from error


@router.delete("/privacy/account", status_code=status.HTTP_204_NO_CONTENT)
def erase_account(user: CurrentUser, db: Db, documents: DocumentStoreDependency):
    try:
        decks = db.scalars(select(PitchDeck).where(PitchDeck.user_id == user.id)).all()
        company = db.get(InvestorCompanyData, user.id)
        startup_idea = db.get(StartupIdeaDocument, user.id)
        company_documents = documents.find_user_documents(user.id)
        documents.erase_user_documents(user.id)
        for deck in decks:
            delete_upload(deck.storage_key)
        if company:
            delete_upload(company.storage_key)
        if startup_idea:
            delete_upload(startup_idea.storage_key)
        for document in company_documents:
            if document.get("dataset_type") in {
                "sales", "testimonials", "founder_sales", "founder_testimonials"
            }:
                storage_key = document.get("storage_key")
                if storage_key:
                    delete_upload(storage_key)
    except Exception as error:
        logger.exception("Account erasure failed before relational commit")
        raise HTTPException(status_code=503, detail="Erasure is incomplete; retry after dependent stores recover") from error
    try:
        for model in (
            Consent, PredictionJob, PitchDeck, StartupIdeaDocument, Notification, SupportTicket
        ):
            db.execute(delete(model).where(model.user_id == user.id))
        db.execute(delete(InvestorMatch).where(InvestorMatch.investor_id == user.id))
        db.delete(user)
        db.commit()
    except Exception as error:
        db.rollback()
        logger.exception("Relational account erasure failed after dependent-store operations")
        raise HTTPException(status_code=503, detail="Erasure is incomplete; retry after dependent stores recover") from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)
