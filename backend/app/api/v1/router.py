import asyncio
import base64
import hashlib
import json
import logging
import secrets
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from math import ceil
from pathlib import Path
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import FileResponse, StreamingResponse
from pymongo.errors import PyMongoError
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.rate_limit import client_ip, rate_limiter
from app.core.security import create_access_token, current_user, hash_password, require_role, verify_password
from app.db.database import get_db
from app.db.mongo import DocumentStore
from app.models import (
    AccountNotificationPreference, Consent, EmailVerificationToken, ExternalDataset, ExternalRecord, FounderAgentRun, FounderAssistantInteraction, FounderDocumentShare, FounderInsight, FounderProfile, FounderSavedInvestor, FundingEvent, InvestorAccountPreference, InvestorActivity, InvestorAssistantInteraction, InvestorDiligenceNote, InvestorCompanyData,
    InvestorDocumentAnalysis, InvestorInvestmentTransaction, InvestorMatch, InvestorPipelineDeal,
    InvestorPreference, InvestorProfile, InvestorSavedReport, InvestorUploadedDocument, InvestorValuation, InvestorWatchlistItem,
    Notification, OAuthConnection, PitchDeck, PredictionJob, Startup, StartupIdeaDocument, StartupMilestone,
    SupportTicket, SupportTicketEvent, User,
)
from app.schemas.api import (
    AssistantQuestion, ChangePasswordInput, ConsentInput, EmailAddressInput, EmailVerificationInput, FounderAgentRunRequest, FounderCertificationInput, FounderDocumentShareInput, FounderEducationInput, FounderExperienceInput, FounderProfileInput, FounderTeamMemberInput, FundingEventInput, InvestorAccountPreferenceInput, InvestorDiligenceNoteCreate, InvestorDiligenceNoteUpdate,
    InvestorPipelineInput, InvestorPreferenceInput, InvestorProfileInput,
    InvestorTransactionInput, InvestorValuationInput, LoginRequest,
    NotificationPreferenceInput, RegisterRequest, StartupInput, SupportTicketInput, SupportTicketReplyInput, SupportTicketStatusInput,
)
from app.services.ai_agent import (
    AIProviderRequestError,
    AIProviderUnavailableError,
    answer_investor_question,
    answer_with_configured_provider_for_founder,
    check_ai_provider_health,
    get_ai_provider_status,
)
from app.services.data_ingestion import (
    ingest_records,
    parse_uploaded_dataset,
    seed_isolated_demo_workspace,
)
from app.services.document_analysis import (
    DocumentValidationError,
    extract_document_text,
    render_analysis_report_pdf,
    validate_analysis_upload,
)
from app.services.email_verification import EmailDeliveryUnavailable, deliver_verification_email
from app.services.fx import get_inr_fx_rates
from app.services.founder_agents import (
    AGENT_DEFINITIONS as FOUNDER_AGENT_DEFINITIONS,
    AGENT_MAP as FOUNDER_AGENT_MAP,
    answer_routed_founder_question,
    execute_founder_agent,
    serialize_agent_run,
    serialize_founder_insight,
)
from app.services.investor_analysis import (
    analyze_company_data,
    parse_sales_csv,
    parse_testimonials,
)
from app.services.sales_csv import inspect_sales_csv, parse_sales_csv_flexible
from app.services.notifications import (
    NOTIFICATION_CATEGORIES,
    notification_channel,
    notify_user,
    publish_notification_event,
    serialize_notification,
)
from app.services.investor_portfolio import summarize_portfolio
from app.services.money import to_inr
from app.services.storage import (
    delete_upload,
    read_bytes,
    resolve_upload_path,
    sanitize_filename,
    save_bytes,
    store_company_source,
    store_profile_image,
    store_pdf_upload,
    store_upload,
)
from app.workers.tasks import process_document_analysis, run_investor_document_analysis, score_startup
from ml.src.matching.ranker import rank_compatible_startups
from ml.src.labels.build_labels import load_label_definition
from ml.src.readiness.service import assess_readiness

router = APIRouter()
from app.api.v1.universal_ingestion_router import router as _universal_ingestion_router  # noqa: E402
router.include_router(_universal_ingestion_router)
from app.api.v1.messaging_router import router as _messaging_router  # noqa: E402
router.include_router(_messaging_router)
from app.api.v1.legal_docs_router import router as _legal_docs_router  # noqa: E402
router.include_router(_legal_docs_router)
logger = logging.getLogger(__name__)
FOUNDER_DEFAULT_CONSENT_PURPOSES = (
    "profile_storage",
    "profile_discovery",
    "model_scoring",
    "document_storage",
)
ALLOWED_FOUNDER_CONTACT_FIELDS = frozenset({
    "phone",
    "location",
    "website",
    "linkedin",
    "bio",
    "years_experience",
    "team_size",
    "highlights",
    "expertise",
    "github",
    "x",
    "instagram",
    "twitter",
    "organization",
    "role_title",
    "headline",
})
RESERVED_FOUNDER_CONTACT_KEYS = frozenset({
    "profile_photo_storage_key",
    "profile_photo_content_type",
})
ALLOWED_INVESTOR_CONTACT_FIELDS = frozenset({
    "phone",
    "location",
    "investor_type",
    "investment_focus",
    "investment_style",
    "bio",
    "website",
    "linkedin",
    "x",
    "twitter",
})
Db = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(current_user)]
Founder = Annotated[User, Depends(require_role("founder"))]
Investor = Annotated[User, Depends(require_role("investor"))]


def require_support_operator(user: CurrentUser) -> User:
    if user.role not in {"support", "admin"}:
        raise HTTPException(status_code=403, detail="Support operator access is required")
    return user


SupportOperator = Annotated[User, Depends(require_support_operator)]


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
        "raise_amount_unit": "INR",
        "thesis": startup.thesis,
    }


def _has_consent(db: Session, user_id: str, purpose: str) -> bool:
    latest = db.scalar(
        select(Consent).where(Consent.user_id == user_id, Consent.purpose == purpose)
        .order_by(Consent.recorded_at.desc(), Consent.id.desc()).limit(1)
    )
    return latest is not None and latest.granted


def _document_source(db: Session, founder_id: str, document_type: str, document_id: str):
    if document_type == "pitch_deck":
        document = db.get(PitchDeck, document_id)
        if document is None or document.user_id != founder_id:
            return None
    elif document_type == "startup_idea":
        document = db.get(StartupIdeaDocument, founder_id)
        if document is None or document_id != founder_id:
            return None
    else:
        return None
    path = Path(settings.upload_dir).resolve() / document.storage_key
    if not path.is_file():
        return None
    return document, path


def _revoke_document_shares(
    db: Session, founder_id: str, document_type: str, document_id: str, storage_key: str
) -> None:
    now = datetime.now(timezone.utc)
    shares = db.scalars(select(FounderDocumentShare).where(
        FounderDocumentShare.founder_id == founder_id,
        FounderDocumentShare.document_type == document_type,
        FounderDocumentShare.document_id == document_id,
        FounderDocumentShare.storage_key == storage_key,
        FounderDocumentShare.revoked_at.is_(None),
    )).all()
    for share in shares:
        share.revoked_at = now


def _shared_document(db: Session, investor_id: str, share_id: str):
    share = db.get(FounderDocumentShare, share_id)
    if share is None or share.investor_id != investor_id or share.revoked_at is not None:
        return None
    if not _has_consent(db, investor_id, "account_storage"):
        return None
    if not _has_consent(db, share.founder_id, "document_storage"):
        return None
    source = _document_source(db, share.founder_id, share.document_type, share.document_id)
    if source is None:
        return None
    document, path = source
    if document.storage_key != share.storage_key:
        return None
    return share, document, path


def _issue_verification_email(db: Session, user: User) -> str:
    raw_token = secrets.token_urlsafe(48)
    token = EmailVerificationToken(
        user_id=user.id,
        token_hash=hashlib.sha256(raw_token.encode()).hexdigest(),
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
    )
    db.add(token)
    db.commit()
    try:
        deliver_verification_email(user.email, raw_token)
    except EmailDeliveryUnavailable:
        logger.warning("Email verification delivery unavailable for user id %s", user.id)
        return "unavailable"
    return "sent"


def _require_consent(db: Session, user_id: str, purpose: str) -> None:
    if not _has_consent(db, user_id, purpose):
        raise HTTPException(status_code=403, detail=f"Active {purpose} consent is required")


def _visible_startup(db: Session, investor: User, startup_id: str) -> Startup:
    _require_consent(db, investor.id, "investor_discovery")
    startup = db.get(Startup, startup_id)
    if startup is None or startup.profile_visibility != "public" or not _has_consent(
        db, startup.founder_id, "profile_discovery"
    ):
        raise HTTPException(status_code=404, detail="Startup not found")
    if startup.founder_id == investor.id:
        raise HTTPException(status_code=404, detail="Startup not found")
    return startup


def _record_investor_activity(
    db: Session, investor_id: str, activity_type: str, title: str,
    detail: str = "", startup_id: str | None = None,
) -> None:
    db.add(InvestorActivity(
        investor_id=investor_id, activity_type=activity_type, title=title,
        detail=detail, startup_id=startup_id,
    ))
    notify_user(
        db,
        investor_id,
        title=title,
        body=detail,
        category="matching",
        priority="normal",
        action_url="/investor/portfolio",
        event_key=f"investor_act:{investor_id}:{activity_type}:{startup_id or 'none'}:{hashlib.sha256((title + detail).encode()).hexdigest()[:12]}",
    )


def _investor_portfolio_records(db: Session, investor_id: str) -> dict:
    transactions = db.scalars(
        select(InvestorInvestmentTransaction)
        .where(InvestorInvestmentTransaction.investor_id == investor_id)
        .order_by(InvestorInvestmentTransaction.transacted_at.desc())
    ).all()
    valuations = db.scalars(
        select(InvestorValuation)
        .where(InvestorValuation.investor_id == investor_id)
        .order_by(InvestorValuation.valued_at.desc())
    ).all()
    pipeline = db.scalars(
        select(InvestorPipelineDeal)
        .where(InvestorPipelineDeal.investor_id == investor_id)
        .order_by(InvestorPipelineDeal.updated_at.desc())
    ).all()
    watchlist = db.scalars(
        select(InvestorWatchlistItem)
        .where(InvestorWatchlistItem.investor_id == investor_id)
        .order_by(InvestorWatchlistItem.created_at.desc())
    ).all()
    startup_ids = {
        item.startup_id for item in [*transactions, *valuations, *pipeline, *watchlist]
    }
    startups = {
        item.id: item for item in db.scalars(select(Startup).where(Startup.id.in_(startup_ids))).all()
    } if startup_ids else {}
    visible = {
        startup_id: startup for startup_id, startup in startups.items()
        if startup.profile_visibility == "public"
        and _has_consent(db, startup.founder_id, "profile_discovery")
        and _has_consent(db, investor_id, "investor_discovery")
        and startup.founder_id != investor_id
    }
    # Investor-owned financial records remain visible to that investor if a
    # founder later revokes public consent; private startup names/sector do not.
    transactions = [item for item in transactions if item.startup_id in startups]
    valuations = [item for item in valuations if item.startup_id in startups]
    pipeline = [item for item in pipeline if item.startup_id in visible]
    watchlist = [item for item in watchlist if item.startup_id in visible]
    summary = summarize_portfolio(transactions, valuations, visible, pipeline, watchlist)
    return {
        "summary": summary,
        "holdings": summary["holdings"],
        "transactions": [{
            "id": item.id, "startup_id": item.startup_id,
            "startup_name": visible[item.startup_id].name if item.startup_id in visible else "Private startup",
            "transaction_type": item.transaction_type, "amount": item.amount,
            "cost_basis": item.cost_basis, "currency": item.currency,
            "transacted_at": item.transacted_at.isoformat(),
            "source_note": item.source_note,
            "verification_status": item.verification_status,
        } for item in transactions],
        "valuations": [{
            "id": item.id, "startup_id": item.startup_id,
            "startup_name": visible[item.startup_id].name if item.startup_id in visible else "Private startup", "value": item.value,
            "currency": item.currency, "valued_at": item.valued_at.isoformat(),
            "source_note": item.source_note,
            "verification_status": item.verification_status,
        } for item in valuations],
        "pipeline": [{
            "id": item.id, "startup_id": item.startup_id,
            "startup_name": visible[item.startup_id].name,
            "stage": item.stage, "note": item.note,
            "updated_at": item.updated_at.isoformat(),
        } for item in pipeline],
        "watchlist": [{
            "id": item.id, "startup_id": item.startup_id,
            "startup_name": visible[item.startup_id].name,
            "subsector": visible[item.startup_id].subsector,
            "stage": visible[item.startup_id].stage,
            "created_at": item.created_at.isoformat(),
        } for item in watchlist],
    }


def _investor_recent_activity(db: Session, investor_id: str, limit: int = 12) -> list[dict]:
    events = db.scalars(
        select(InvestorActivity).where(InvestorActivity.investor_id == investor_id)
        .order_by(InvestorActivity.created_at.desc()).limit(limit)
    ).all()
    notifications = db.scalars(
        select(Notification).where(Notification.user_id == investor_id)
        .order_by(Notification.created_at.desc()).limit(limit)
    ).all()
    items = [{
        "id": item.id, "title": item.title, "body": item.detail,
        "created_at": item.created_at.isoformat(), "activity_type": item.activity_type,
    } for item in events]
    for row, event in zip(items, events):
        if event.startup_id:
            startup = db.get(Startup, event.startup_id)
            if startup is None or startup.profile_visibility != "public" or not _has_consent(
                db, startup.founder_id, "profile_discovery"
            ) or not _has_consent(db, investor_id, "investor_discovery"):
                row["title"] = "Investor activity updated"
                row["body"] = "A startup profile is no longer publicly available."
    items.extend({
        "id": item.id, "title": item.title, "body": item.body,
        "created_at": item.created_at.isoformat(), "activity_type": "notification",
    } for item in notifications)
    items.sort(key=lambda item: item["created_at"], reverse=True)
    return items[:limit]


@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, db: Db):
    rate_limiter.check(f"register:{client_ip(request)}", limit=15, window_seconds=60)
    email = str(payload.email).lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="Account already exists")
    user = User(email=email, password_hash=hash_password(payload.password), role=payload.role)
    try:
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
            db.add(FounderProfile(user_id=user.id, display_name=payload.display_name))
        else:
            db.add(InvestorProfile(user_id=user.id, display_name=payload.display_name))
        db.commit()
    except IntegrityError as error:
        db.rollback()
        if db.scalar(select(User).where(User.email == email)):
            raise HTTPException(status_code=409, detail="Account already exists") from error
        raise
    delivery = _issue_verification_email(db, user)
    return {"user_id": user.id, "role": user.role, "email_verified": user.email_verified,
            "verification_email_status": delivery}


@router.post("/auth/token")
def login(payload: LoginRequest, request: Request, db: Db):
    email = str(payload.email).lower()
    rate_limiter.check(f"login:{client_ip(request)}:{email}", limit=20, window_seconds=60)
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if settings.require_email_verification and not user.email_verified:
        raise HTTPException(status_code=403, detail="Email verification is required before signing in")
    return {
        "access_token": create_access_token(user),
        "token_type": "bearer",
        "role": user.role,
    }


@router.post("/auth/email-verification/resend", status_code=status.HTTP_202_ACCEPTED)
def resend_email_verification(payload: EmailAddressInput, db: Db):
    """Rate-limited resend with the same response for unknown and known emails."""
    user = db.scalar(select(User).where(User.email == str(payload.email).lower()))
    if user is None or user.email_verified:
        return {"accepted": True, "message": "If the account exists and needs verification, an email will be sent."}
    now = datetime.now(timezone.utc)
    recent = db.scalars(select(EmailVerificationToken).where(
        EmailVerificationToken.user_id == user.id,
        EmailVerificationToken.created_at >= now - timedelta(hours=1),
    ).order_by(EmailVerificationToken.created_at.desc())).all()
    most_recent_created = recent[0].created_at if recent else None
    if most_recent_created is not None and most_recent_created.tzinfo is None:
        most_recent_created = most_recent_created.replace(tzinfo=timezone.utc)
    if most_recent_created is not None and (now - most_recent_created).total_seconds() < 60:
        return {"accepted": True, "message": "If the account exists and needs verification, an email will be sent."}
    if len(recent) >= 3:
        return {"accepted": True, "message": "If the account exists and needs verification, an email will be sent."}
    _issue_verification_email(db, user)
    return {"accepted": True, "message": "If the account exists and needs verification, an email will be sent."}


@router.post("/auth/email-verification/confirm")
def confirm_email_verification(payload: EmailVerificationInput, db: Db):
    token_hash = hashlib.sha256(payload.token.encode()).hexdigest()
    token = db.scalar(select(EmailVerificationToken).where(EmailVerificationToken.token_hash == token_hash))
    if token is None:
        raise HTTPException(status_code=400, detail="Invalid verification link")
    user = db.get(User, token.user_id)
    if user is None:
        raise HTTPException(status_code=400, detail="Invalid verification link")
    if token.consumed_at is not None:
        if user.email_verified:
            return {"status": "already_verified", "email_verified": True}
        raise HTTPException(status_code=409, detail="This verification link has already been used")
    now = datetime.now(timezone.utc)
    expires_at = token.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= now:
        raise HTTPException(status_code=410, detail="This verification link has expired. Request a new one.")
    token.consumed_at = now
    user.email_verified = True
    for previous in db.scalars(select(EmailVerificationToken).where(
        EmailVerificationToken.user_id == user.id,
        EmailVerificationToken.consumed_at.is_(None),
        EmailVerificationToken.id != token.id,
    )).all():
        previous.consumed_at = now
    db.commit()
    return {"status": "verified", "email_verified": True}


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
    user.token_version = (user.token_version or 1) + 1
    db.commit()
    return {"updated": True}


@router.get("/founders/me/profile")
def get_founder_profile(user: Founder, db: Db):
    profile = db.get(FounderProfile, user.id)
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    contact_data = dict(profile.contact_data or {}) if profile else {}
    contact_data.pop("profile_photo_storage_key", None)
    contact_data.pop("profile_photo_content_type", None)
    return {
        "user_id": user.id,
        "email_verified": user.email_verified,
        "display_name": profile.display_name if profile else "",
        "contact_data": contact_data,
        "profile_photo_available": bool((profile.contact_data or {}).get("profile_photo_storage_key")) if profile else False,
        "startup": (
            _startup_public(startup) | {
                "raise_amount": None if startup.raise_amount_original_unit == "REVIEW_REQUIRED" else startup.raise_amount_original if startup.raise_amount_original_unit else startup.raise_amount,
                "raise_amount_unit": "REVIEW_REQUIRED" if startup.raise_amount_original_unit == "REVIEW_REQUIRED" else startup.raise_amount_original_unit or "INR_CRORE",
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
    submitted_keys = set(payload.contact_data.keys())
    if submitted_keys & RESERVED_FOUNDER_CONTACT_KEYS:
        raise HTTPException(status_code=422, detail="Internal profile photo keys cannot be modified directly")
    disallowed = submitted_keys - ALLOWED_FOUNDER_CONTACT_FIELDS - {"experience", "education", "certifications"}
    if disallowed:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported contact_data fields: {', '.join(sorted(disallowed))}",
        )
    profile = db.get(FounderProfile, user.id)
    if profile is None:
        profile = FounderProfile(user_id=user.id)
        db.add(profile)
    profile.display_name = payload.display_name
    # Preserve server-managed photo keys and structured sub-records; only update allowlisted fields.
    existing_contact = dict(profile.contact_data or {})
    for key in ALLOWED_FOUNDER_CONTACT_FIELDS:
        if key in payload.contact_data:
            existing_contact[key] = payload.contact_data[key]
    profile.contact_data = existing_contact
    notify_user(
        db,
        user.id,
        title="Founder profile updated",
        body="Your personal founder profile details were saved.",
        category="profile",
        priority="normal",
        action_url="/founder/profile",
        event_key=f"founder_profile:{user.id}:{hashlib.sha256((payload.display_name + str(sorted(payload.contact_data.keys()))).encode()).hexdigest()[:12]}",
    )
    db.commit()
    return {"user_id": user.id, "display_name": profile.display_name}


FOUNDER_PROFILE_RECORD_MODELS = {
    "experience": FounderExperienceInput,
    "education": FounderEducationInput,
    "certifications": FounderCertificationInput,
}


def _founder_record_rows(profile: FounderProfile | None, startup: Startup | None, section: str) -> list[dict]:
    if section not in {"experience", "education", "certifications", "team"}:
        raise HTTPException(status_code=404, detail="Unsupported founder profile section")
    if section == "team":
        return list((startup.evidence or {}).get("team_members", [])) if startup else []
    return list((profile.contact_data or {}).get(section, [])) if profile else []


def _write_founder_record_rows(
    db: Session, profile: FounderProfile | None, startup: Startup | None,
    user_id: str, section: str, rows: list[dict],
) -> None:
    if section == "team":
        if startup is None:
            raise HTTPException(status_code=409, detail="Create a company profile before managing team records")
        startup.evidence = {**(startup.evidence or {}), "team_members": rows}
        return
    if profile is None:
        profile = FounderProfile(user_id=user_id, display_name="", contact_data={})
        db.add(profile)
    profile.contact_data = {**(profile.contact_data or {}), section: rows}


def _validate_founder_record(section: str, payload: dict) -> dict:
    model = FounderTeamMemberInput if section == "team" else FOUNDER_PROFILE_RECORD_MODELS.get(section)
    if model is None:
        raise HTTPException(status_code=404, detail="Unsupported founder profile section")
    try:
        return model.model_validate(payload).model_dump(mode="json")
    except Exception as error:
        if isinstance(error, HTTPException):
            raise
        raise HTTPException(status_code=422, detail="Founder record did not pass validation") from error


@router.get("/founders/me/profile-records")
def get_founder_profile_records(user: Founder, db: Db):
    profile = db.get(FounderProfile, user.id)
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    return {
        "experience": _founder_record_rows(profile, startup, "experience"),
        "education": _founder_record_rows(profile, startup, "education"),
        "certifications": _founder_record_rows(profile, startup, "certifications"),
        "team": _founder_record_rows(profile, startup, "team"),
    }


@router.post("/founders/me/profile-records/{section}", status_code=status.HTTP_201_CREATED)
def create_founder_profile_record(section: str, payload: dict, user: Founder, db: Db):
    _require_consent(db, user.id, "profile_storage")
    record = _validate_founder_record(section, payload)
    profile = db.get(FounderProfile, user.id)
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    rows = _founder_record_rows(profile, startup, section)
    record["id"] = str(uuid4())
    rows.append(record)
    _write_founder_record_rows(db, profile, startup, user.id, section, rows)
    db.commit()
    return record


@router.put("/founders/me/profile-records/{section}/{record_id}")
def update_founder_profile_record(section: str, record_id: str, payload: dict, user: Founder, db: Db):
    _require_consent(db, user.id, "profile_storage")
    record = _validate_founder_record(section, payload)
    profile = db.get(FounderProfile, user.id)
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    rows = _founder_record_rows(profile, startup, section)
    index = next((i for i, item in enumerate(rows) if item.get("id") == record_id), None)
    if index is None:
        raise HTTPException(status_code=404, detail="Founder profile record not found")
    record["id"] = record_id
    rows[index] = record
    _write_founder_record_rows(db, profile, startup, user.id, section, rows)
    db.commit()
    return record


@router.delete("/founders/me/profile-records/{section}/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_founder_profile_record(section: str, record_id: str, user: Founder, db: Db):
    _require_consent(db, user.id, "profile_storage")
    profile = db.get(FounderProfile, user.id)
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    rows = _founder_record_rows(profile, startup, section)
    retained = [item for item in rows if item.get("id") != record_id]
    if len(retained) == len(rows):
        raise HTTPException(status_code=404, detail="Founder profile record not found")
    _write_founder_record_rows(db, profile, startup, user.id, section, retained)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/founders/me/profile-photo", status_code=status.HTTP_200_OK)
async def upload_founder_profile_photo(user: Founder, db: Db, file: UploadFile = File(...)):
    _require_consent(db, user.id, "profile_storage")
    filename = sanitize_filename(file.filename or "profile-photo", "profile-photo")
    content = await file.read(settings.max_profile_image_bytes + 1)
    if len(content) > settings.max_profile_image_bytes:
        raise HTTPException(status_code=413, detail="Profile photo exceeds the configured image limit")
    try:
        storage_key, _path = store_profile_image(filename, file.content_type or "", content)
    except ValueError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    profile = db.get(FounderProfile, user.id)
    if profile is None:
        profile = FounderProfile(user_id=user.id, display_name="", contact_data={})
        db.add(profile)
    contact_data = dict(profile.contact_data or {})
    old_key = contact_data.get("profile_photo_storage_key")
    contact_data["profile_photo_storage_key"] = storage_key
    contact_data["profile_photo_content_type"] = file.content_type
    profile.contact_data = contact_data
    try:
        db.commit()
    except SQLAlchemyError as error:
        db.rollback()
        delete_upload(storage_key)
        logger.exception("Founder profile photo metadata could not be saved")
        raise HTTPException(status_code=503, detail="Profile photo could not be saved") from error
    if old_key:
        delete_upload(old_key)
    return {"available": True, "filename": filename, "size_bytes": len(content)}


@router.get("/founders/me/profile-photo")
def download_founder_profile_photo(user: Founder, db: Db):
    profile = db.get(FounderProfile, user.id)
    contact_data = profile.contact_data if profile else {}
    storage_key = (contact_data or {}).get("profile_photo_storage_key")
    if not storage_key:
        raise HTTPException(status_code=404, detail="Founder profile photo not found")
    try:
        file_path = resolve_upload_path(storage_key)
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Founder profile photo file is unavailable") from error
    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Founder profile photo file is unavailable")
    media_type = (contact_data or {}).get("profile_photo_content_type") or "application/octet-stream"
    return FileResponse(file_path, media_type=media_type, filename="profile-photo")


@router.delete("/founders/me/profile-photo", status_code=status.HTTP_204_NO_CONTENT)
def delete_founder_profile_photo(user: Founder, db: Db):
    _require_consent(db, user.id, "profile_storage")
    profile = db.get(FounderProfile, user.id)
    contact_data = dict(profile.contact_data or {}) if profile else {}
    storage_key = contact_data.pop("profile_photo_storage_key", None)
    contact_data.pop("profile_photo_content_type", None)
    if not storage_key or profile is None:
        raise HTTPException(status_code=404, detail="Founder profile photo not found")
    profile.contact_data = contact_data
    db.commit()
    delete_upload(storage_key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/startups", status_code=status.HTTP_201_CREATED)
def create_startup(payload: StartupInput, user: Founder, db: Db):
    _require_consent(db, user.id, "profile_storage")
    if payload.profile_visibility == "public":
        _require_consent(db, user.id, "profile_discovery")
    if db.scalar(select(Startup).where(Startup.founder_id == user.id)):
        raise HTTPException(status_code=409, detail="A startup profile already exists")
    values = payload.model_dump(exclude={"raise_amount_unit"})
    values["raise_amount_original"] = payload.raise_amount
    values["raise_amount_original_unit"] = payload.raise_amount_unit if payload.raise_amount is not None else None
    try:
        values["raise_amount"] = to_inr(payload.raise_amount, payload.raise_amount_unit)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    startup = Startup(founder_id=user.id, **values)
    db.add(startup)
    db.commit()
    if startup.profile_visibility == "public":
        try:
            from app.workers.tasks import notify_matching_investors_task
            notify_matching_investors_task.delay(startup.id)
        except Exception:
            from app.api.v1.messaging_router import notify_matching_investors_sync
            notify_matching_investors_sync(db, startup.id)
    return _startup_public(startup) | {"profile_visibility": startup.profile_visibility}


@router.get("/founders/me/readiness")
def get_founder_readiness(user: Founder, db: Db):
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    if startup is None:
        return {
            "output_type": "evidence_readiness",
            "is_prediction": False,
            "funding_probability_influenced": False,
            "completeness": None,
            "present_count": 0,
            "required_count": 7,
            "missing_evidence": [],
            "unverified_evidence": [],
            "suggestions": {},
        }
    return assess_readiness(startup.evidence)


@router.put("/startups/me")
def update_startup(payload: StartupInput, user: Founder, db: Db):
    _require_consent(db, user.id, "profile_storage")
    if payload.profile_visibility == "public":
        _require_consent(db, user.id, "profile_discovery")
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    if startup is None:
        raise HTTPException(status_code=404, detail="Startup profile not found")
    values = payload.model_dump(exclude={"raise_amount_unit", "evidence"})
    submitted_evidence = payload.model_dump(include={"evidence"}).get("evidence") if "evidence" in payload.model_fields_set else {}
    from app.services.feature_builder import sanitize_client_evidence
    values["evidence"] = sanitize_client_evidence(startup.evidence, submitted_evidence)
    values["raise_amount_original"] = payload.raise_amount
    values["raise_amount_original_unit"] = payload.raise_amount_unit if payload.raise_amount is not None else None
    try:
        if not (startup.raise_amount_original_unit == "REVIEW_REQUIRED" and payload.raise_amount is None):
            values["raise_amount"] = to_inr(payload.raise_amount, payload.raise_amount_unit)
        else:
            values.pop("raise_amount", None)
            values.pop("raise_amount_original", None)
            values.pop("raise_amount_original_unit", None)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    previous_visibility = startup.profile_visibility
    for key, value in values.items():
        setattr(startup, key, value)
    notify_user(
        db,
        user.id,
        title="Company profile updated",
        body=f"{startup.name} profile changes were saved.",
        category="profile",
        priority="normal",
        action_url="/founder/dashboard",
        event_key=f"startup_update:{startup.id}:{hashlib.sha256((startup.name + startup.stage + str(startup.raise_amount)).encode()).hexdigest()[:12]}",
    )
    db.commit()
    if previous_visibility != "public" and startup.profile_visibility == "public":
        try:
            from app.workers.tasks import notify_matching_investors_task
            notify_matching_investors_task.delay(startup.id)
        except Exception:
            from app.api.v1.messaging_router import notify_matching_investors_sync
            notify_matching_investors_sync(db, startup.id)
    return _startup_public(startup) | {"profile_visibility": startup.profile_visibility}


@router.get("/founders/me/funding-events")
def list_founder_funding_events(user: Founder, db: Db):
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    if startup is None:
        return []
    events = db.scalars(
        select(FundingEvent)
        .where(FundingEvent.startup_id == startup.id)
        .order_by(FundingEvent.announced_at.desc())
    ).all()
    return [
        {
            "id": ev.id,
            "startup_id": ev.startup_id,
            "amount": ev.amount,
            "currency": ev.currency,
            "instrument": ev.instrument,
            "announced_at": ev.announced_at.isoformat(),
            "source": ev.source,
            "verification_status": ev.verification_status,
        }
        for ev in events
    ]


@router.post("/founders/me/funding-events", status_code=status.HTTP_201_CREATED)
def create_founder_funding_event(payload: FundingEventInput, user: Founder, db: Db):
    _require_consent(db, user.id, "profile_storage")
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    if startup is None:
        raise HTTPException(status_code=409, detail="Create a startup profile before recording funding events")
    event = FundingEvent(
        startup_id=startup.id,
        amount=payload.amount,
        currency=payload.currency,
        instrument=payload.instrument.strip(),
        announced_at=payload.announced_at,
        source=payload.source.strip() or "founder_reported",
        verification_status="unverified",
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return {
        "id": event.id,
        "startup_id": event.startup_id,
        "amount": event.amount,
        "currency": event.currency,
        "instrument": event.instrument,
        "announced_at": event.announced_at.isoformat(),
        "source": event.source,
        "verification_status": event.verification_status,
    }


@router.delete("/founders/me/funding-events/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_founder_funding_event(event_id: str, user: Founder, db: Db):
    _require_consent(db, user.id, "profile_storage")
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    event = db.get(FundingEvent, event_id)
    if startup is None or event is None or event.startup_id != startup.id:
        raise HTTPException(status_code=404, detail="Funding event not found")
    db.delete(event)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/startups/discover")
def discover_startups(
    user: Investor,
    db: Db,
    q: str = Query(default="", max_length=160),
    sector: str | None = Query(default=None, max_length=80),
    subsector: str | None = Query(default=None, max_length=80),
    stage: str | None = Query(default=None, max_length=40),
    geography: str | None = Query(default=None, max_length=80),
    min_raise: Decimal | None = Query(default=None, ge=0),
    max_raise: Decimal | None = Query(default=None, gt=0),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    sort: str = Query(default="name", pattern="^(name|raise_asc|raise_desc)$"),
):
    _require_consent(db, user.id, "investor_discovery")
    if min_raise is not None and max_raise is not None and min_raise > max_raise:
        raise HTTPException(status_code=422, detail="Minimum raise must not exceed maximum raise")
    candidates = db.scalars(select(Startup).where(Startup.profile_visibility == "public")).all()
    founder_ids = {item.founder_id for item in candidates if item.founder_id != user.id}
    consented_founders: set[str] = set()
    if founder_ids:
        consent_rows = db.scalars(
            select(Consent)
            .where(Consent.user_id.in_(founder_ids), Consent.purpose == "profile_discovery")
            .order_by(Consent.recorded_at.desc())
        ).all()
        seen_founders: set[str] = set()
        for row in consent_rows:
            if row.user_id not in seen_founders:
                seen_founders.add(row.user_id)
                if row.granted:
                    consented_founders.add(row.user_id)
    candidates = [item for item in candidates if item.founder_id != user.id
        and (item.name or "").strip()
        and (item.stage or "").strip() and (item.subsector or "").strip() and (item.geography or "").strip()
        and item.founder_id in consented_founders]
    term = q.strip().casefold()
    candidates = [item for item in candidates if (
        (not term or term in item.name.casefold() or term in item.thesis.casefold())
        and (not sector or item.subsector.casefold() == sector.strip().casefold())
        and (not subsector or item.subsector.casefold() == subsector.strip().casefold())
        and (not stage or item.stage.casefold() == stage.strip().casefold())
        and (not geography or item.geography.casefold() == geography.strip().casefold())
        and (item.raise_amount is not None or (min_raise is None and max_raise is None))
        and (min_raise is None or item.raise_amount is not None and item.raise_amount >= min_raise)
        and (max_raise is None or item.raise_amount is not None and item.raise_amount <= max_raise)
    )]
    if sort == "raise_asc":
        candidates.sort(key=lambda item: (item.raise_amount is None, item.raise_amount or Decimal("0"), item.name.casefold()))
    elif sort == "raise_desc":
        candidates.sort(key=lambda item: (item.raise_amount is None, -(item.raise_amount or Decimal("0")), item.name.casefold()))
    else:
        candidates.sort(key=lambda item: item.name.casefold())
    total = len(candidates)
    start = (page - 1) * page_size
    preferences = db.get(InvestorPreference, user.id)
    can_match = preferences is not None and _has_consent(db, user.id, "investor_matching") and any((
        preferences.stages, preferences.subsectors, preferences.geographies,
        preferences.ticket_min is not None, preferences.ticket_max is not None,
        preferences.thesis_terms,
    ))
    scores = {}
    if can_match:
        ranked = rank_compatible_startups(
            {key: getattr(preferences, key) for key in ("stages", "subsectors", "geographies", "ticket_min", "ticket_max", "thesis_terms")},
            [_startup_public(item) | {"startup_id": item.id} for item in candidates],
            filter_incompatible=False,
        )
        scores = {item["startup_id"]: {"compatibility_score": item["compatibility_score"], "match_reasons": item["reasons"]} for item in ranked}
    results = [_startup_public(item) | scores.get(item.id, {}) for item in candidates[start:start + page_size]]
    return {"results": results, "total": total, "page": page, "page_size": page_size, "total_pages": ceil(total / page_size) if total else 0, "currency": "INR"}


@router.get("/startups/{startup_id}")
def get_startup(startup_id: str, user: CurrentUser, db: Db):
    if user.role == "investor":
        _require_consent(db, user.id, "investor_discovery")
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
    values = payload.model_dump(exclude={"ticket_unit"})
    try:
        values["ticket_min"] = to_inr(payload.ticket_min, payload.ticket_unit)
        values["ticket_max"] = to_inr(payload.ticket_max, payload.ticket_unit)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    for key, value in values.items():
        setattr(preference, key, value)
    db.commit()
    return values | {"ticket_unit": "INR"}


@router.get("/investors/me/preferences")
def get_investor_preferences(user: Investor, db: Db):
    preference = db.get(InvestorPreference, user.id)
    if preference is None:
        return {"stages": [], "subsectors": [], "geographies": [], "ticket_min": None,
                "ticket_max": None, "ticket_unit": "INR", "thesis_terms": []}
    return {key: getattr(preference, key) for key in (
        "stages", "subsectors", "geographies", "ticket_min", "ticket_max", "thesis_terms"
    )} | {"ticket_unit": "INR"}


@router.get("/investors/me/account-preferences")
def get_investor_account_preferences(user: Investor, db: Db):
    preference = db.get(InvestorAccountPreference, user.id)
    if preference is None:
        return {"theme": "Light", "language": "English", "currency": "INR"}
    return {"theme": preference.theme, "language": preference.language, "currency": preference.currency,
            "updated_at": preference.updated_at.isoformat()}


@router.put("/investors/me/account-preferences")
def update_investor_account_preferences(
    payload: InvestorAccountPreferenceInput, user: Investor, db: Db
):
    preference = db.get(InvestorAccountPreference, user.id)
    if preference is None:
        preference = InvestorAccountPreference(user_id=user.id)
        db.add(preference)
    preference.theme = payload.theme
    preference.language = payload.language
    preference.currency = payload.currency
    preference.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"theme": preference.theme, "language": preference.language,
            "currency": preference.currency, "updated_at": preference.updated_at.isoformat()}


@router.get("/founders/me/account-preferences")
def get_founder_account_preferences(user: Founder, db: Db):
    preference = db.get(InvestorAccountPreference, user.id)
    if preference is None:
        return {"theme": "Light", "language": "English (India)", "currency": "INR"}
    return {"theme": preference.theme, "language": preference.language,
            "currency": preference.currency, "updated_at": preference.updated_at.isoformat()}


@router.put("/founders/me/account-preferences")
def update_founder_account_preferences(
    payload: InvestorAccountPreferenceInput, user: Founder, db: Db
):
    preference = db.get(InvestorAccountPreference, user.id)
    if preference is None:
        preference = InvestorAccountPreference(user_id=user.id)
        db.add(preference)
    preference.theme = payload.theme
    preference.language = payload.language
    preference.currency = payload.currency
    preference.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"theme": preference.theme, "language": preference.language,
            "currency": preference.currency, "updated_at": preference.updated_at.isoformat()}


def _public_investor_contact_data(raw: dict | None) -> dict:
    return {
        key: value
        for key, value in (raw or {}).items()
        if key in ALLOWED_INVESTOR_CONTACT_FIELDS
    }


@router.get("/investors/me/profile")
def get_investor_profile(user: Investor, db: Db):
    profile = db.get(InvestorProfile, user.id)
    contact = profile.contact_data if profile else {}
    return {
        "user_id": user.id,
        "email": user.email,
        "email_verified": user.email_verified,
        "display_name": profile.display_name if profile else "",
        "contact_data": _public_investor_contact_data(contact),
        "has_profile_photo": bool((contact or {}).get("profile_photo_storage_key")),
        "email_change_enabled": False,
    }


@router.put("/investors/me/profile")
def update_investor_profile(payload: InvestorProfileInput, user: Investor, db: Db):
    _require_consent(db, user.id, "account_storage")
    profile = db.get(InvestorProfile, user.id)
    if profile is None:
        profile = InvestorProfile(user_id=user.id)
        db.add(profile)
    existing = dict(profile.contact_data or {})
    merged = {
        key: value
        for key, value in (payload.contact_data or {}).items()
        if key in ALLOWED_INVESTOR_CONTACT_FIELDS
    }
    for reserved_key in RESERVED_FOUNDER_CONTACT_KEYS:
        if reserved_key in existing:
            merged[reserved_key] = existing[reserved_key]
    profile.display_name = payload.display_name
    profile.contact_data = merged
    notify_user(
        db,
        user.id,
        title="Investor profile updated",
        body="Your investor profile details were saved.",
        category="profile",
        priority="normal",
        action_url="/investor/profile",
        event_key=f"investor_profile:{user.id}:{hashlib.sha256((payload.display_name + str(sorted((payload.contact_data or {}).keys()))).encode()).hexdigest()[:12]}",
    )
    db.commit()
    return {
        "user_id": user.id,
        "email": user.email,
        "email_verified": user.email_verified,
        "display_name": profile.display_name,
        "contact_data": _public_investor_contact_data(profile.contact_data),
        "has_profile_photo": bool((profile.contact_data or {}).get("profile_photo_storage_key")),
        "email_change_enabled": False,
    }


@router.post("/investors/me/profile-photo", status_code=status.HTTP_200_OK)
async def upload_investor_profile_photo(user: Investor, db: Db, file: UploadFile = File(...)):
    _require_consent(db, user.id, "account_storage")
    filename = sanitize_filename(file.filename or "profile-photo", "profile-photo")
    content = await file.read(settings.max_profile_image_bytes + 1)
    if len(content) > settings.max_profile_image_bytes:
        raise HTTPException(status_code=413, detail="Profile photo exceeds the configured 2 MB image limit")
    try:
        storage_key, _path = store_profile_image(filename, file.content_type or "", content)
    except ValueError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    profile = db.get(InvestorProfile, user.id)
    if profile is None:
        profile = InvestorProfile(user_id=user.id, display_name="", contact_data={})
        db.add(profile)
    contact_data = dict(profile.contact_data or {})
    old_key = contact_data.get("profile_photo_storage_key")
    contact_data["profile_photo_storage_key"] = storage_key
    contact_data["profile_photo_content_type"] = file.content_type
    profile.contact_data = contact_data
    try:
        db.commit()
    except SQLAlchemyError as error:
        db.rollback()
        delete_upload(storage_key)
        raise HTTPException(status_code=503, detail="Profile photo could not be saved") from error
    if old_key:
        delete_upload(old_key)
    return {"available": True, "has_profile_photo": True, "filename": filename, "size_bytes": len(content)}


@router.get("/investors/me/profile-photo")
def download_investor_profile_photo(user: Investor, db: Db):
    profile = db.get(InvestorProfile, user.id)
    contact_data = profile.contact_data if profile else {}
    storage_key = (contact_data or {}).get("profile_photo_storage_key")
    if not storage_key:
        raise HTTPException(status_code=404, detail="Investor profile photo not found")
    try:
        file_path = resolve_upload_path(storage_key)
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Investor profile photo file is unavailable") from error
    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Investor profile photo file is unavailable")
    media_type = (contact_data or {}).get("profile_photo_content_type") or "application/octet-stream"
    return FileResponse(
        file_path,
        media_type=media_type,
        filename="profile-photo",
        headers={"Cache-Control": "private, no-store"},
    )


@router.delete("/investors/me/profile-photo", status_code=status.HTTP_204_NO_CONTENT)
def delete_investor_profile_photo(user: Investor, db: Db):
    _require_consent(db, user.id, "account_storage")
    profile = db.get(InvestorProfile, user.id)
    contact_data = dict(profile.contact_data or {}) if profile else {}
    storage_key = contact_data.pop("profile_photo_storage_key", None)
    contact_data.pop("profile_photo_content_type", None)
    if not storage_key or profile is None:
        raise HTTPException(status_code=404, detail="Investor profile photo not found")
    profile.contact_data = contact_data
    db.commit()
    delete_upload(storage_key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _investor_match_response(db: Session, investor_id: str, matches: list[InvestorMatch]) -> list[dict]:
    """Serialize only matches whose startups remain public and consented."""
    results = []
    for match in matches:
        startup = db.get(Startup, match.startup_id)
        if (
            startup is None
            or startup.founder_id == investor_id
            or startup.profile_visibility != "public"
            or not _has_consent(db, startup.founder_id, "profile_discovery")
        ):
            continue
        reasons = match.reasons or []
        results.append({
            "startup_id": startup.id,
            "compatibility_score": match.compatibility_score,
            "output_type": "investor_compatibility_ranking",
            "is_probability": False,
            "disclaimer": "Compatibility is not the chance of receiving investment.",
            "criteria": match.criteria or {},
            "reasons": reasons,
            "match_reasons": reasons,
            "name": startup.name,
            "stage": startup.stage,
            "subsector": startup.subsector,
            "geography": startup.geography,
            "raise_amount": startup.raise_amount,
        })
    return results


@router.get("/matches")
def get_matches(user: Investor, db: Db):
    """Read persisted matches without recalculating or changing database state."""
    _require_consent(db, user.id, "investor_matching")
    _require_consent(db, user.id, "investor_discovery")
    if db.get(InvestorPreference, user.id) is None:
        raise HTTPException(status_code=409, detail="Investor preferences are required before matching")
    saved = db.scalars(select(InvestorMatch).where(
        InvestorMatch.investor_id == user.id
    ).order_by(InvestorMatch.compatibility_score.desc(), InvestorMatch.startup_id)).all()
    return {
        "output_type": "investor_compatibility_ranking",
        "disclaimer": "Compatibility is not the chance of receiving investment.",
        "matches": _investor_match_response(db, user.id, saved),
    }


@router.post("/matches/refresh")
def refresh_matches(user: Investor, db: Db):
    """Explicitly calculate and persist the investor's current compatible startups."""
    _require_consent(db, user.id, "investor_matching")
    _require_consent(db, user.id, "investor_discovery")
    preference = db.get(InvestorPreference, user.id)
    if preference is None:
        raise HTTPException(status_code=409, detail="Investor preferences are required before matching")
    candidates = db.scalars(select(Startup).where(Startup.profile_visibility == "public")).all()
    candidates = [startup for startup in candidates
        if startup.founder_id != user.id and _has_consent(db, startup.founder_id, "profile_discovery")]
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
    _record_investor_activity(
        db, user.id, "matching_refreshed", "Startup matches refreshed",
        f"{len(matches)} consented public startup compatibility result(s) calculated.",
    )
    db.commit()
    saved = db.scalars(select(InvestorMatch).where(
        InvestorMatch.investor_id == user.id
    ).order_by(InvestorMatch.compatibility_score.desc(), InvestorMatch.startup_id)).all()
    return {
        "output_type": "investor_compatibility_ranking",
        "disclaimer": "Compatibility is not the chance of receiving investment.",
        "matches": _investor_match_response(db, user.id, saved),
    }


@router.get("/investors/me/portfolio")
def get_investor_portfolio(user: Investor, db: Db):
    portfolio = _investor_portfolio_records(db, user.id)
    return portfolio | {
        "disclaimer": "Investment and valuation entries are investor-reported and remain unverified unless evidence review changes their status.",
        "currency_note": "Amounts are reported in INR. No currency conversion is performed.",
    }


@router.post("/investors/me/portfolio/transactions", status_code=status.HTTP_201_CREATED)
def create_investor_transaction(
    payload: InvestorTransactionInput, user: Investor, db: Db
):
    startup = _visible_startup(db, user, payload.startup_id)
    if payload.transaction_type == "realization":
        earlier = db.scalars(select(InvestorInvestmentTransaction).where(
            InvestorInvestmentTransaction.investor_id == user.id,
            InvestorInvestmentTransaction.startup_id == startup.id,
        )).all()
        invested = sum((Decimal(item.amount) for item in earlier if item.transaction_type in {"investment", "follow_on"}), Decimal("0"))
        disposed = sum((Decimal(item.cost_basis or 0) for item in earlier if item.transaction_type == "realization"), Decimal("0"))
        if payload.cost_basis > invested - disposed + Decimal("0.005"):
            raise HTTPException(status_code=422, detail="Realization cost basis exceeds this startup's remaining recorded investment")
    transacted_at = payload.transacted_at
    if transacted_at.tzinfo is None:
        transacted_at = transacted_at.replace(tzinfo=timezone.utc)
    transaction = InvestorInvestmentTransaction(
        investor_id=user.id, startup_id=startup.id,
        transaction_type=payload.transaction_type, amount=payload.amount,
        cost_basis=payload.cost_basis, transacted_at=transacted_at,
        source_note=payload.source_note.strip(), verification_status="unverified",
    )
    db.add(transaction)
    deal = db.scalar(select(InvestorPipelineDeal).where(
        InvestorPipelineDeal.investor_id == user.id,
        InvestorPipelineDeal.startup_id == startup.id,
    ))
    if deal is None:
        db.add(InvestorPipelineDeal(investor_id=user.id, startup_id=startup.id, stage="invested"))
    else:
        deal.stage = "invested"
        deal.updated_at = datetime.now(timezone.utc)
    _record_investor_activity(
        db, user.id, "investment_transaction", "Investment transaction recorded",
        f"{payload.transaction_type.replace('_', ' ').title()} recorded for {startup.name}; marked unverified.", startup.id,
    )
    from app.models import InvestorInterest

    interest = db.scalar(
        select(InvestorInterest).where(
            InvestorInterest.investor_id == user.id,
            InvestorInterest.startup_id == startup.id,
        )
    )
    if interest is not None and interest.status == "accepted":
        interest.status = "invested"
    notify_user(
        db,
        startup.founder_id,
        title="Investor recorded an investment claim",
        body=f"An investor recorded a {payload.transaction_type.replace('_', ' ')} transaction for {startup.name}. Note: investor-reported claim, not a verified bank transaction.",
        category="matching",
        priority="high",
        action_url="/founder/messages",
        event_key=f"tx_claim:{transaction.id}",
    )
    db.commit()
    return {"id": transaction.id, "startup_id": startup.id, "startup_name": startup.name,
            "transaction_type": transaction.transaction_type, "amount": transaction.amount,
            "cost_basis": transaction.cost_basis, "currency": transaction.currency,
            "transacted_at": transaction.transacted_at.isoformat(),
            "verification_status": transaction.verification_status}


@router.put("/investors/me/portfolio/transactions/{transaction_id}")
def update_investor_transaction(
    transaction_id: str, payload: InvestorTransactionInput, user: Investor, db: Db
):
    transaction = db.get(InvestorInvestmentTransaction, transaction_id)
    if transaction is None or transaction.investor_id != user.id:
        raise HTTPException(status_code=404, detail="Investment transaction not found")
    if payload.startup_id != transaction.startup_id:
        raise HTTPException(status_code=422, detail="An investment transaction cannot be reassigned to another startup")
    related = db.scalars(select(InvestorInvestmentTransaction).where(
        InvestorInvestmentTransaction.investor_id == user.id,
        InvestorInvestmentTransaction.startup_id == transaction.startup_id,
        InvestorInvestmentTransaction.id != transaction.id,
    )).all()
    invested = sum((Decimal(item.amount) for item in related if item.transaction_type in {"investment", "follow_on"}), Decimal("0"))
    realized_basis = sum((Decimal(item.cost_basis or 0) for item in related if item.transaction_type == "realization"), Decimal("0"))
    if payload.transaction_type in {"investment", "follow_on"}:
        invested += payload.amount
    if payload.transaction_type == "realization":
        realized_basis += Decimal(payload.cost_basis or 0)
    if realized_basis > invested + Decimal("0.005"):
        raise HTTPException(status_code=422, detail="Recorded realizations exceed the remaining investment cost basis")
    transacted_at = payload.transacted_at
    if transacted_at.tzinfo is None:
        transacted_at = transacted_at.replace(tzinfo=timezone.utc)
    transaction.transaction_type = payload.transaction_type
    transaction.amount = payload.amount
    transaction.cost_basis = payload.cost_basis
    transaction.transacted_at = transacted_at
    transaction.source_note = payload.source_note.strip()
    transaction.verification_status = "unverified"
    deal = db.scalar(select(InvestorPipelineDeal).where(
        InvestorPipelineDeal.investor_id == user.id,
        InvestorPipelineDeal.startup_id == transaction.startup_id,
    ))
    if payload.transaction_type in {"investment", "follow_on"} and deal is not None:
        deal.stage = "invested"
        deal.updated_at = datetime.now(timezone.utc)
    _record_investor_activity(
        db, user.id, "investment_transaction_updated", "Investment transaction updated",
        "An investor-reported transaction was changed and remains unverified.", transaction.startup_id,
    )
    db.commit()
    return {"id": transaction.id, "startup_id": transaction.startup_id,
            "transaction_type": transaction.transaction_type, "amount": transaction.amount,
            "cost_basis": transaction.cost_basis, "currency": transaction.currency,
            "transacted_at": transaction.transacted_at.isoformat(),
            "verification_status": transaction.verification_status}


@router.delete("/investors/me/portfolio/transactions/{transaction_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_investor_transaction(transaction_id: str, user: Investor, db: Db):
    transaction = db.get(InvestorInvestmentTransaction, transaction_id)
    if transaction is None or transaction.investor_id != user.id:
        raise HTTPException(status_code=404, detail="Investment transaction not found")
    if transaction.transaction_type in {"investment", "follow_on"}:
        realized_basis = db.scalar(select(InvestorInvestmentTransaction.cost_basis).where(
            InvestorInvestmentTransaction.investor_id == user.id,
            InvestorInvestmentTransaction.startup_id == transaction.startup_id,
            InvestorInvestmentTransaction.transaction_type == "realization",
        ))
        if realized_basis is not None:
            raise HTTPException(status_code=409, detail="An investment with recorded realizations cannot be removed")
    _record_investor_activity(db, user.id, "investment_transaction_deleted", "Investment transaction removed")
    db.delete(transaction)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/investors/me/portfolio/valuations", status_code=status.HTTP_201_CREATED)
def create_investor_valuation(payload: InvestorValuationInput, user: Investor, db: Db):
    startup = _visible_startup(db, user, payload.startup_id)
    transaction_exists = db.scalar(select(InvestorInvestmentTransaction.id).where(
        InvestorInvestmentTransaction.investor_id == user.id,
        InvestorInvestmentTransaction.startup_id == startup.id,
        InvestorInvestmentTransaction.transaction_type.in_(("investment", "follow_on")),
    ).limit(1))
    if transaction_exists is None:
        raise HTTPException(status_code=409, detail="Record an investment before adding a valuation")
    valued_at = payload.valued_at
    if valued_at.tzinfo is None:
        valued_at = valued_at.replace(tzinfo=timezone.utc)
    valuation = InvestorValuation(
        investor_id=user.id, startup_id=startup.id, value=payload.value,
        valued_at=valued_at, source_note=payload.source_note.strip(),
        verification_status="unverified",
    )
    db.add(valuation)
    _record_investor_activity(
        db, user.id, "valuation_recorded", "Portfolio valuation recorded",
        f"A user-reported valuation was recorded for {startup.name}; it is unverified.", startup.id,
    )
    db.commit()
    return {"id": valuation.id, "startup_id": startup.id, "startup_name": startup.name,
            "value": valuation.value, "currency": valuation.currency,
            "valued_at": valuation.valued_at.isoformat(),
            "verification_status": valuation.verification_status}


@router.put("/investors/me/portfolio/valuations/{valuation_id}")
def update_investor_valuation(
    valuation_id: str, payload: InvestorValuationInput, user: Investor, db: Db
):
    valuation = db.get(InvestorValuation, valuation_id)
    if valuation is None or valuation.investor_id != user.id:
        raise HTTPException(status_code=404, detail="Portfolio valuation not found")
    if payload.startup_id != valuation.startup_id:
        raise HTTPException(status_code=422, detail="A valuation cannot be reassigned to another startup")
    valued_at = payload.valued_at
    if valued_at.tzinfo is None:
        valued_at = valued_at.replace(tzinfo=timezone.utc)
    valuation.value = payload.value
    valuation.valued_at = valued_at
    valuation.source_note = payload.source_note.strip()
    valuation.verification_status = "unverified"
    _record_investor_activity(
        db, user.id, "valuation_updated", "Portfolio valuation updated",
        "An investor-reported valuation was changed and remains unverified.", valuation.startup_id,
    )
    db.commit()
    return {"id": valuation.id, "startup_id": valuation.startup_id,
            "value": valuation.value, "currency": valuation.currency,
            "valued_at": valuation.valued_at.isoformat(),
            "verification_status": valuation.verification_status}


@router.delete("/investors/me/portfolio/valuations/{valuation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_investor_valuation(valuation_id: str, user: Investor, db: Db):
    valuation = db.get(InvestorValuation, valuation_id)
    if valuation is None or valuation.investor_id != user.id:
        raise HTTPException(status_code=404, detail="Portfolio valuation not found")
    _record_investor_activity(db, user.id, "valuation_deleted", "Portfolio valuation removed")
    db.delete(valuation)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/investors/me/pipeline")
def save_investor_pipeline_deal(payload: InvestorPipelineInput, user: Investor, db: Db):
    startup = _visible_startup(db, user, payload.startup_id)
    if payload.stage == "invested":
        exists = db.scalar(select(InvestorInvestmentTransaction.id).where(
            InvestorInvestmentTransaction.investor_id == user.id,
            InvestorInvestmentTransaction.startup_id == startup.id,
            InvestorInvestmentTransaction.transaction_type.in_(("investment", "follow_on")),
        ).limit(1))
        if exists is None:
            raise HTTPException(status_code=409, detail="Add a real investment transaction before moving a deal to Invested")
    deal = db.scalar(select(InvestorPipelineDeal).where(
        InvestorPipelineDeal.investor_id == user.id,
        InvestorPipelineDeal.startup_id == startup.id,
    ))
    previous_stage = deal.stage if deal else None
    if deal is None:
        deal = InvestorPipelineDeal(investor_id=user.id, startup_id=startup.id)
        db.add(deal)
    deal.stage = payload.stage
    deal.note = payload.note.strip()
    deal.updated_at = datetime.now(timezone.utc)
    _record_investor_activity(
        db, user.id, "pipeline_stage_changed", "Deal pipeline updated",
        f"{startup.name}: {previous_stage or 'new'} → {payload.stage.replace('_', ' ')}.", startup.id,
    )
    db.commit()
    return {"id": deal.id, "startup_id": startup.id, "startup_name": startup.name,
            "stage": deal.stage, "note": deal.note, "updated_at": deal.updated_at.isoformat()}


@router.delete("/investors/me/pipeline/{startup_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_investor_pipeline_deal(startup_id: str, user: Investor, db: Db):
    deal = db.scalar(select(InvestorPipelineDeal).where(
        InvestorPipelineDeal.investor_id == user.id,
        InvestorPipelineDeal.startup_id == startup_id,
    ))
    if deal is None:
        raise HTTPException(status_code=404, detail="Pipeline deal not found")
    if deal.stage == "invested":
        raise HTTPException(status_code=409, detail="An invested deal cannot be removed from the pipeline")
    _record_investor_activity(
        db, user.id, "pipeline_removed", "Deal removed from pipeline", startup_id=startup_id,
    )
    db.delete(deal)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/investors/me/watchlist/{startup_id}", status_code=status.HTTP_201_CREATED)
def add_investor_watchlist_item(startup_id: str, user: Investor, db: Db):
    startup = _visible_startup(db, user, startup_id)
    item = db.scalar(select(InvestorWatchlistItem).where(
        InvestorWatchlistItem.investor_id == user.id,
        InvestorWatchlistItem.startup_id == startup.id,
    ))
    if item is None:
        item = InvestorWatchlistItem(investor_id=user.id, startup_id=startup.id)
        db.add(item)
        _record_investor_activity(db, user.id, "watchlist_added", "Startup saved to watchlist", startup_id=startup.id)
        db.commit()
    return {"id": item.id, "startup_id": startup.id, "startup_name": startup.name,
            "created_at": item.created_at.isoformat()}


@router.delete("/investors/me/watchlist/{startup_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_investor_watchlist_item(startup_id: str, user: Investor, db: Db):
    item = db.scalar(select(InvestorWatchlistItem).where(
        InvestorWatchlistItem.investor_id == user.id,
        InvestorWatchlistItem.startup_id == startup_id,
    ))
    if item is None:
        raise HTTPException(status_code=404, detail="Saved startup not found")
    _record_investor_activity(
        db, user.id, "watchlist_removed", "Startup removed from watchlist", startup_id=startup_id,
    )
    db.delete(item)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/investors/me/diligence-notes")
def list_investor_diligence_notes(
    user: Investor, db: Db, startup_id: str = Query(min_length=1, max_length=36),
):
    _visible_startup(db, user, startup_id)
    notes = db.scalars(select(InvestorDiligenceNote).where(
        InvestorDiligenceNote.investor_id == user.id,
        InvestorDiligenceNote.startup_id == startup_id,
    ).order_by(InvestorDiligenceNote.updated_at.desc())).all()
    return [{
        "id": item.id, "startup_id": item.startup_id, "content": item.content,
        "created_at": item.created_at.isoformat(), "updated_at": item.updated_at.isoformat(),
    } for item in notes]


@router.post("/investors/me/diligence-notes", status_code=status.HTTP_201_CREATED)
def create_investor_diligence_note(
    payload: InvestorDiligenceNoteCreate, user: Investor, db: Db,
):
    startup = _visible_startup(db, user, payload.startup_id)
    note = InvestorDiligenceNote(
        investor_id=user.id, startup_id=startup.id, content=payload.content,
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return {
        "id": note.id, "startup_id": note.startup_id, "content": note.content,
        "created_at": note.created_at.isoformat(), "updated_at": note.updated_at.isoformat(),
    }


@router.put("/investors/me/diligence-notes/{note_id}")
def update_investor_diligence_note(
    note_id: str, payload: InvestorDiligenceNoteUpdate, user: Investor, db: Db,
):
    note = db.get(InvestorDiligenceNote, note_id)
    if note is None or note.investor_id != user.id:
        raise HTTPException(status_code=404, detail="Diligence note not found")
    _visible_startup(db, user, note.startup_id)
    note.content = payload.content
    note.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {
        "id": note.id, "startup_id": note.startup_id, "content": note.content,
        "created_at": note.created_at.isoformat(), "updated_at": note.updated_at.isoformat(),
    }


@router.delete("/investors/me/diligence-notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_investor_diligence_note(note_id: str, user: Investor, db: Db):
    note = db.get(InvestorDiligenceNote, note_id)
    if note is None or note.investor_id != user.id:
        raise HTTPException(status_code=404, detail="Diligence note not found")
    _visible_startup(db, user, note.startup_id)
    db.delete(note)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/investors/me/dashboard")
def get_investor_dashboard(user: Investor, db: Db):
    portfolio = _investor_portfolio_records(db, user.id)
    activities = _investor_recent_activity(db, user.id)
    match_count = 0
    if _has_consent(db, user.id, "investor_matching") and _has_consent(db, user.id, "investor_discovery"):
        saved_matches = db.scalars(select(InvestorMatch).where(
            InvestorMatch.investor_id == user.id
        )).all()
        match_count = len(_investor_match_response(db, user.id, saved_matches))
    return {
        "portfolio": portfolio["summary"],
        "pipeline": portfolio["pipeline"],
        "watchlist": portfolio["watchlist"],
        "recent_activity": activities,
        "activity_status": "available" if activities else "empty",
        "match_count": match_count,
        "portfolio_disclaimer": "Portfolio calculations use investor-entered transactions and valuations, which are not independently verified.",
    }


def _founder_discovery_startup(db: Session, user: User) -> Startup:
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    if startup is None:
        raise HTTPException(status_code=409, detail="Create a startup profile before finding investors")
    if startup.profile_visibility != "public" or not _has_consent(db, user.id, "profile_discovery"):
        raise HTTPException(
            status_code=403,
            detail="Make your startup discoverable and grant profile discovery consent before finding investors",
        )
    return startup


def _founder_investor_match(db: Session, startup: Startup, investor: User) -> dict | None:
    if investor.role != "investor" or not (
        _has_consent(db, investor.id, "investor_matching")
        and _has_consent(db, investor.id, "investor_profile_sharing")
    ):
        return None
    preference = db.get(InvestorPreference, investor.id)
    if preference is None:
        return None
    investor_preferences = {
        key: getattr(preference, key)
        for key in ("stages", "subsectors", "geographies", "ticket_min", "ticket_max", "thesis_terms")
    }
    for key in ("stages", "subsectors", "geographies", "thesis_terms"):
        investor_preferences[key] = investor_preferences[key] or []
    if not any((
        investor_preferences["stages"], investor_preferences["subsectors"],
        investor_preferences["geographies"], investor_preferences["ticket_min"] is not None,
        investor_preferences["ticket_max"] is not None, investor_preferences["thesis_terms"],
    )):
        return None
    ranked = rank_compatible_startups(
        investor_preferences, [_startup_public(startup) | {"startup_id": startup.id}]
    )
    if not ranked:
        return None
    profile = db.get(InvestorProfile, investor.id)
    return {
        "investor_id": investor.id,
        "name": profile.display_name if profile and profile.display_name else "Investor on FinForge",
        "organization": (profile.contact_data or {}).get("organization", "") if profile else "",
        "preferences": {
            key: investor_preferences[key]
            for key in ("stages", "subsectors", "geographies", "ticket_min", "ticket_max")
        },
        "compatibility_score": ranked[0]["compatibility_score"],
        "reasons": ranked[0]["reasons"],
        "criteria": ranked[0]["criteria"],
    }


@router.get("/founders/me/investor-matches")
def get_founder_investor_matches(user: Founder, db: Db):
    startup = _founder_discovery_startup(db, user)
    investors = db.scalars(select(User).where(User.role == "investor")).all()
    investor_ids = [inv.id for inv in investors]
    if not investor_ids:
        return {
            "output_type": "founder_investor_compatibility_ranking",
            "disclaimer": (
                "Compatibility reflects consented thesis overlap only. It is not investment likelihood, "
                "and investor contact details are not shared."
            ),
            "matches": [],
        }
    consent_rows = db.scalars(
        select(Consent)
        .where(
            Consent.user_id.in_(investor_ids),
            Consent.purpose.in_(("investor_matching", "investor_profile_sharing")),
        )
        .order_by(Consent.recorded_at.desc())
    ).all()
    latest_consents: dict[tuple[str, str], bool] = {}
    for row in consent_rows:
        key = (row.user_id, row.purpose)
        if key not in latest_consents:
            latest_consents[key] = row.granted
    prefs_by_id = {
        p.user_id: p
        for p in db.scalars(select(InvestorPreference).where(InvestorPreference.user_id.in_(investor_ids))).all()
    }
    profiles_by_id = {
        p.user_id: p
        for p in db.scalars(select(InvestorProfile).where(InvestorProfile.user_id.in_(investor_ids))).all()
    }
    startup_payload = [_startup_public(startup) | {"startup_id": startup.id}]
    matches = []
    for investor in investors:
        if not (
            latest_consents.get((investor.id, "investor_matching"), False)
            and latest_consents.get((investor.id, "investor_profile_sharing"), False)
        ):
            continue
        preference = prefs_by_id.get(investor.id)
        if preference is None:
            continue
        investor_preferences = {
            key: getattr(preference, key)
            for key in ("stages", "subsectors", "geographies", "ticket_min", "ticket_max", "thesis_terms")
        }
        for key in ("stages", "subsectors", "geographies", "thesis_terms"):
            investor_preferences[key] = investor_preferences[key] or []
        if not any((
            investor_preferences["stages"], investor_preferences["subsectors"],
            investor_preferences["geographies"], investor_preferences["ticket_min"] is not None,
            investor_preferences["ticket_max"] is not None, investor_preferences["thesis_terms"],
        )):
            continue
        ranked = rank_compatible_startups(investor_preferences, startup_payload)
        if not ranked:
            continue
        profile = profiles_by_id.get(investor.id)
        matches.append({
            "investor_id": investor.id,
            "name": profile.display_name if profile and profile.display_name else "Investor on FinForge",
            "organization": (profile.contact_data or {}).get("organization", "") if profile else "",
            "preferences": {
                key: investor_preferences[key]
                for key in ("stages", "subsectors", "geographies", "ticket_min", "ticket_max")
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


@router.get("/founders/me/saved-investors")
def get_founder_saved_investors(user: Founder, db: Db):
    startup = _founder_discovery_startup(db, user)
    saved = db.scalars(select(FounderSavedInvestor).where(
        FounderSavedInvestor.founder_id == user.id
    ).order_by(FounderSavedInvestor.created_at.desc())).all()
    results = []
    for item in saved:
        investor = db.get(User, item.investor_id)
        if investor is None:
            continue
        match = _founder_investor_match(db, startup, investor)
        if match is not None:
            results.append({**match, "saved_at": item.created_at.isoformat()})
    return results


@router.put("/founders/me/saved-investors/{investor_id}")
def save_founder_investor(investor_id: str, user: Founder, db: Db):
    startup = _founder_discovery_startup(db, user)
    investor = db.get(User, investor_id)
    if investor is None or _founder_investor_match(db, startup, investor) is None:
        raise HTTPException(status_code=404, detail="Eligible investor match not found")
    saved = db.get(FounderSavedInvestor, (user.id, investor_id))
    if saved is None:
        saved = FounderSavedInvestor(founder_id=user.id, investor_id=investor_id)
        db.add(saved)
        db.commit()
    return {"investor_id": investor_id, "saved": True, "saved_at": saved.created_at.isoformat()}


@router.delete("/founders/me/saved-investors/{investor_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_founder_saved_investor(investor_id: str, user: Founder, db: Db):
    saved = db.get(FounderSavedInvestor, (user.id, investor_id))
    if saved is None:
        raise HTTPException(status_code=404, detail="Saved investor not found")
    db.delete(saved)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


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
    rate_limiter.check(f"upload:{user.id}", limit=30, window_seconds=60)
    _require_consent(db, user.id, "document_storage")
    filename = sanitize_filename(file.filename or "upload", "upload")
    content = await file.read(settings.max_upload_bytes + 1)
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Pitch deck exceeds the configured upload limit")
    try:
        storage_key, _ = store_upload(filename, file.content_type or "", content)
    except ValueError as error:
        raise HTTPException(status_code=415, detail=str(error))
    deck = PitchDeck(
        user_id=user.id, filename=filename, storage_key=storage_key,
        content_type=file.content_type or "", size_bytes=len(content),
    )
    db.add(deck)
    db.flush()
    notify_user(
        db,
        user.id,
        title="Document uploaded",
        body=f"{filename} was saved to your document vault.",
        category="documents",
        priority="normal",
        action_url="/founder/documents",
        event_key=f"deck_upload:{deck.id}",
    )
    db.commit()
    return {"deck_id": deck.id, "status": deck.status, "filename": deck.filename, "size_bytes": deck.size_bytes}


@router.put("/pitch-decks/{deck_id}", status_code=status.HTTP_200_OK)
async def replace_pitch_deck(deck_id: str, user: Founder, db: Db, file: UploadFile = File(...)):
    _require_consent(db, user.id, "document_storage")
    deck = db.get(PitchDeck, deck_id)
    if deck is None or deck.user_id != user.id:
        raise HTTPException(status_code=404, detail="Pitch deck not found")
    filename = sanitize_filename(file.filename or "upload", "upload")
    content = await file.read(settings.max_upload_bytes + 1)
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Pitch deck exceeds the configured upload limit")
    try:
        storage_key, _ = store_upload(filename, file.content_type or "", content)
    except ValueError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    old_storage_key = deck.storage_key
    _revoke_document_shares(db, user.id, "pitch_deck", deck.id, old_storage_key)
    deck.filename = filename
    deck.storage_key = storage_key
    deck.content_type = file.content_type or ""
    deck.size_bytes = len(content)
    try:
        db.commit()
    except SQLAlchemyError as error:
        db.rollback()
        delete_upload(storage_key)
        logger.exception("Pitch deck metadata could not be replaced")
        raise HTTPException(status_code=503, detail="Pitch deck could not be replaced") from error
    delete_upload(old_storage_key)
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


@router.get("/pitch-decks/{deck_id}/download")
def download_pitch_deck(deck_id: str, user: Founder, db: Db):
    deck = db.get(PitchDeck, deck_id)
    if deck is None or deck.user_id != user.id:
        raise HTTPException(status_code=404, detail="Pitch deck not found")
    file_path = Path(settings.upload_dir).resolve() / deck.storage_key
    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Pitch deck file is unavailable")
    return FileResponse(file_path, media_type=deck.content_type, filename=deck.filename)


@router.delete("/pitch-decks/{deck_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_pitch_deck(deck_id: str, user: Founder, db: Db):
    deck = db.get(PitchDeck, deck_id)
    if deck is None or deck.user_id != user.id:
        raise HTTPException(status_code=404, detail="Pitch deck not found")
    storage_key = deck.storage_key
    _revoke_document_shares(db, user.id, "pitch_deck", deck.id, storage_key)
    db.delete(deck)
    db.commit()
    delete_upload(storage_key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/founders/me/startup-idea")
def get_startup_idea_document(user: Founder, db: Db):
    document = db.get(StartupIdeaDocument, user.id)
    if document is None:
        return {"available": False}
    file_path = Path(settings.upload_dir).resolve() / document.storage_key
    if not file_path.is_file():
        return {"available": False, "filename": document.filename, "file_unavailable": True}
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
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Startup idea PDF exceeds the configured upload limit")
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
    if previous_key:
        _revoke_document_shares(db, user.id, "startup_idea", user.id, previous_key)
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


@router.get("/founders/me/startup-idea/download")
def download_startup_idea_document(user: Founder, db: Db):
    document = db.get(StartupIdeaDocument, user.id)
    if document is None:
        raise HTTPException(status_code=404, detail="Startup idea PDF not found")
    file_path = Path(settings.upload_dir).resolve() / document.storage_key
    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Startup idea PDF file is unavailable")
    return FileResponse(file_path, media_type="application/pdf", filename=document.filename)


@router.delete("/founders/me/startup-idea", status_code=status.HTTP_204_NO_CONTENT)
def delete_startup_idea_document(user: Founder, db: Db):
    document = db.get(StartupIdeaDocument, user.id)
    if document is None:
        raise HTTPException(status_code=404, detail="Startup idea PDF not found")
    storage_key = document.storage_key
    _revoke_document_shares(db, user.id, "startup_idea", user.id, storage_key)
    db.delete(document)
    db.commit()
    delete_upload(storage_key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/founders/me/document-shares")
def list_founder_document_shares(user: Founder, db: Db):
    shares = db.scalars(select(FounderDocumentShare).where(
        FounderDocumentShare.founder_id == user.id,
        FounderDocumentShare.revoked_at.is_(None),
    ).order_by(FounderDocumentShare.created_at.desc())).all()
    items = []
    for share in shares:
        investor_profile = db.get(InvestorProfile, share.investor_id)
        items.append({
            "share_id": share.id,
            "investor_id": share.investor_id,
            "investor_name": investor_profile.display_name if investor_profile and investor_profile.display_name else "Investor",
            "document_type": share.document_type,
            "document_id": share.document_id,
            "created_at": share.created_at.isoformat(),
        })
    return items


@router.post("/founders/me/document-shares/{document_type}/{document_id}", status_code=status.HTTP_201_CREATED)
def grant_founder_document_share(
    document_type: str, document_id: str, payload: FounderDocumentShareInput, user: Founder, db: Db
):
    _require_consent(db, user.id, "document_storage")
    investor = db.get(User, payload.investor_id)
    if investor is None or investor.role != "investor":
        raise HTTPException(status_code=404, detail="Investor account not found")
    if not _has_consent(db, investor.id, "account_storage"):
        raise HTTPException(status_code=403, detail="Investor account processing consent is unavailable")
    source = _document_source(db, user.id, document_type, document_id)
    if source is None:
        raise HTTPException(status_code=404, detail="Founder document not found")
    document, _path = source
    existing = db.scalar(select(FounderDocumentShare).where(
        FounderDocumentShare.founder_id == user.id,
        FounderDocumentShare.investor_id == investor.id,
        FounderDocumentShare.document_type == document_type,
        FounderDocumentShare.document_id == document_id,
        FounderDocumentShare.storage_key == document.storage_key,
        FounderDocumentShare.revoked_at.is_(None),
    ))
    if existing is not None:
        return {"share_id": existing.id, "status": "shared"}
    share = FounderDocumentShare(
        founder_id=user.id, investor_id=investor.id, document_type=document_type,
        document_id=document_id, storage_key=document.storage_key,
    )
    db.add(share)
    db.flush()
    notify_user(
        db,
        investor.id,
        title="Founder shared a document",
        body="A founder granted your account access to a private document.",
        category="documents",
        priority="normal",
        action_url="/investor/documents",
        event_key=f"doc_share:{share.id}",
    )
    db.commit()
    return {"share_id": share.id, "status": "shared"}


@router.delete("/founders/me/document-shares/{share_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_founder_document_share(share_id: str, user: Founder, db: Db):
    share = db.get(FounderDocumentShare, share_id)
    if share is None or share.founder_id != user.id:
        raise HTTPException(status_code=404, detail="Document share not found")
    if share.revoked_at is None:
        share.revoked_at = datetime.now(timezone.utc)
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/investors/me/shared-documents")
def list_investor_shared_documents(user: Investor, db: Db):
    if not _has_consent(db, user.id, "account_storage"):
        raise HTTPException(status_code=403, detail="Account processing consent is unavailable")
    shares = db.scalars(select(FounderDocumentShare).where(
        FounderDocumentShare.investor_id == user.id,
        FounderDocumentShare.revoked_at.is_(None),
    ).order_by(FounderDocumentShare.created_at.desc())).all()
    result = []
    for share in shares:
        resolved = _shared_document(db, user.id, share.id)
        if resolved is None:
            continue
        _share, document, path = resolved
        result.append({
            "share_id": share.id,
            "document_type": share.document_type,
            "document_id": share.document_id,
            "filename": document.filename,
            "content_type": document.content_type,
            "size_bytes": document.size_bytes,
            "shared_at": share.created_at.isoformat(),
        })
    return result


@router.get("/investors/me/shared-documents/{share_id}/download")
def download_investor_shared_document(share_id: str, user: Investor, db: Db):
    resolved = _shared_document(db, user.id, share_id)
    if resolved is None:
        raise HTTPException(status_code=404, detail="Shared document not found or no longer available")
    share, document, path = resolved
    return FileResponse(path, media_type=document.content_type, filename=document.filename)


@router.get("/scores/feature-schema")
def score_feature_schema(user: CurrentUser):
    from app.services.feature_builder import get_model_feature_schema
    return get_model_feature_schema()


@router.put("/reviewer/startups/{startup_id}/evidence/{item_key}/verify")
def reviewer_verify_evidence(
    startup_id: str,
    item_key: str,
    payload: dict,
    db: Db,
    user: User = Depends(require_role("reviewer")),
):
    from app.services.feature_builder import ALLOWED_EVIDENCE_ITEMS
    if item_key not in ALLOWED_EVIDENCE_ITEMS:
        raise HTTPException(status_code=422, detail=f"Unknown evidence item '{item_key}'")
    startup = db.get(Startup, startup_id)
    if startup is None:
        raise HTTPException(status_code=404, detail="Startup not found")
    status_val = str(payload.get("verification_status") or "verified")
    if status_val not in {"verified", "rejected", "self_reported"}:
        raise HTTPException(status_code=422, detail="verification_status must be verified, rejected, or self_reported")
    ev = dict(startup.evidence or {})
    item = dict(ev.get(item_key) if isinstance(ev.get(item_key), dict) else {})
    item["verification_status"] = status_val
    item["verified_by"] = user.id
    item["verified_at"] = datetime.now(timezone.utc).isoformat()
    ev[item_key] = item
    startup.evidence = ev
    db.commit()
    return {"startup_id": startup.id, "item_key": item_key, "verification_status": status_val}


@router.post("/scores/predict", status_code=status.HTTP_202_ACCEPTED)
def predict(user: Founder, db: Db):
    rate_limiter.check(f"predict:{user.id}", limit=20, window_seconds=60)
    _require_consent(db, user.id, "model_scoring")
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    if startup is None:
        raise HTTPException(status_code=409, detail="Create a startup profile before requesting a score")
    from app.services.feature_builder import build_model_features, derive_evidence_from_records
    derive_evidence_from_records(db, startup)
    try:
        model_features = build_model_features(db, startup)
        ev = dict(startup.evidence or {})
        ev["model_features"] = model_features
        startup.evidence = ev
        db.commit()
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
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
def list_notifications(
    user: CurrentUser,
    db: Db,
    category: str | None = Query(default=None),
    unread_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    include_meta: bool = Query(default=False),
):
    filters = [Notification.user_id == user.id]
    if category:
        filters.append(Notification.category == category)
    if unread_only:
        filters.append(Notification.read.is_(False))
    items = db.scalars(
        select(Notification)
        .where(*filters)
        .order_by(Notification.created_at.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    serialized = [serialize_notification(item) for item in items]
    if not include_meta:
        return serialized
    total = int(db.scalar(select(func.count()).select_from(Notification).where(*filters)) or 0)
    unread_count = int(
        db.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user.id, Notification.read.is_(False))
        )
        or 0
    )
    return {
        "items": serialized,
        "unread_count": unread_count,
        "total": total,
        "limit": limit,
        "offset": offset,
        "has_more": (offset + len(serialized)) < total,
    }


@router.get("/notifications/unread-count")
def get_notification_unread_count(user: CurrentUser, db: Db):
    unread_count = int(
        db.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user.id, Notification.read.is_(False))
        )
        or 0
    )
    return {"unread_count": unread_count}


@router.patch("/notifications/read-all")
@router.post("/notifications/read-all")
def mark_all_notifications_read(user: CurrentUser, db: Db):
    result = db.execute(
        update(Notification)
        .where(Notification.user_id == user.id, Notification.read.is_(False))
        .values(read=True)
    )
    db.commit()
    publish_notification_event(user.id, {"type": "unread_sync", "unread_count": 0})
    return {"updated": int(result.rowcount or 0), "unread_count": 0}


@router.get("/notifications/stream")
async def stream_notifications(request: Request, user: CurrentUser, db: Db):
    initial_unread = int(
        db.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user.id, Notification.read.is_(False))
        )
        or 0
    )
    redis_url = settings.redis_url

    async def event_generator():
        yield f"event: init\ndata: {json.dumps({'unread_count': initial_unread})}\n\n"
        if not redis_url:
            return
        pubsub = None
        client = None
        try:
            import redis.asyncio as aioredis

            client = aioredis.from_url(redis_url, decode_responses=True)
            pubsub = client.pubsub()
            await pubsub.subscribe(notification_channel(user.id))
            while True:
                if await request.is_disconnected():
                    break
                msg = await pubsub.get_message(ignore_subscribe_messages=True, timeout=15.0)
                if msg and msg.get("data"):
                    yield f"event: notification\ndata: {msg['data']}\n\n"
                else:
                    yield f"event: ping\ndata: {json.dumps({'ok': True})}\n\n"
                await asyncio.sleep(0.05)
        except asyncio.CancelledError:
            raise
        except Exception:
            yield f"event: ping\ndata: {json.dumps({'fallback': 'polling'})}\n\n"
        finally:
            if pubsub is not None:
                try:
                    await pubsub.unsubscribe(notification_channel(user.id))
                    await pubsub.close()
                except Exception:
                    pass
            if client is not None:
                try:
                    await client.close()
                except Exception:
                    pass

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/notifications/preferences")
def list_notification_preferences(user: CurrentUser, db: Db):
    preferences = db.scalars(select(AccountNotificationPreference).where(
        AccountNotificationPreference.user_id == user.id
    ).order_by(AccountNotificationPreference.category.asc())).all()
    return {
        "items": [{
            "category": item.category,
            "in_app_enabled": item.in_app_enabled,
            "email_enabled": item.email_enabled,
            "updated_at": item.updated_at.isoformat(),
        } for item in preferences],
        "email_delivery_configured": bool(settings.smtp_host and settings.smtp_sender_email),
    }


@router.put("/notifications/preferences/{category}")
def update_notification_preference(
    category: str, payload: NotificationPreferenceInput, user: CurrentUser, db: Db
):
    if category not in NOTIFICATION_CATEGORIES:
        raise HTTPException(status_code=404, detail="Notification category not found")
    preference = db.get(AccountNotificationPreference, (user.id, category))
    if preference is None:
        preference = AccountNotificationPreference(user_id=user.id, category=category)
        db.add(preference)
    preference.in_app_enabled = payload.in_app_enabled
    preference.email_enabled = payload.email_enabled
    preference.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {
        "category": preference.category,
        "in_app_enabled": preference.in_app_enabled,
        "email_enabled": preference.email_enabled,
        "email_delivery_configured": bool(settings.smtp_host and settings.smtp_sender_email),
        "updated_at": preference.updated_at.isoformat(),
    }


@router.patch("/notifications/{notification_id}/read")
def mark_notification_read(notification_id: str, user: CurrentUser, db: Db):
    item = db.get(Notification, notification_id)
    if item is None or item.user_id != user.id:
        raise HTTPException(status_code=404, detail="Notification not found")
    item.read = True
    db.commit()
    publish_notification_event(user.id, {"type": "notification_read", "id": item.id})
    return serialize_notification(item)


@router.get("/ai/status")
def ai_provider_status(user: CurrentUser, check_health: bool = Query(default=False)):
    del user
    return check_ai_provider_health() if check_health else get_ai_provider_status()


@router.get("/health/details")
def internal_health_details(user: CurrentUser, db: Db, documents: DocumentStoreDependency):
    """Non-secret internal diagnostics for PostgreSQL, MongoDB, Redis, ML artifacts, and AI status."""
    del user
    from sqlalchemy import text
    checks: dict[str, dict[str, Any]] = {}
    try:
        db.execute(text("SELECT 1"))
        checks["postgres"] = {"ok": True}
    except Exception as exc:
        checks["postgres"] = {"ok": False, "error": type(exc).__name__}
    try:
        documents.client.admin.command("ping")
        checks["mongodb"] = {"ok": True}
    except Exception as exc:
        checks["mongodb"] = {"ok": False, "error": type(exc).__name__}
    try:
        import redis
        r = redis.Redis.from_url(settings.redis_url, socket_connect_timeout=2, socket_timeout=2)
        checks["redis"] = {"ok": bool(r.ping())}
    except Exception as exc:
        checks["redis"] = {"ok": False, "error": type(exc).__name__}
    meta_path = Path(settings.model_dir) / "model_metadata.json"
    model_info: dict[str, Any] = {"available": False, "outputs_separated": True}
    if meta_path.exists():
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        model_info = {
            "available": True,
            "model_version": meta.get("model_version"),
            "synthetic": bool(meta.get("synthetic")),
            "data_notice": meta.get("data_notice"),
            "outputs_separated": True,
        }
    ai_stat = check_ai_provider_health()
    return {
        "status": "ok" if all(v.get("ok") for v in checks.values()) else "degraded",
        "dependencies": checks,
        "ml_model": model_info,
        "ai_provider": {
            "provider": ai_stat.get("provider"),
            "configured": ai_stat.get("configured"),
            "health_ok": ai_stat.get("health_ok"),
            "fallback": ai_stat.get("fallback"),
        },
    }


def _persist_founder_assistant_response(
    user: User, db: Session, question: str, result: dict, conversation_id: str | None = None
) -> dict:
    if user.role != "founder":
        return result
    conv_id = conversation_id or str(uuid4())
    interaction = FounderAssistantInteraction(
        founder_id=user.id,
        conversation_id=conv_id,
        agent_type=result.get("agent_type"),
        mode=result.get("mode"),
        question=question,
        answer=result.get("answer", ""),
        citations=result.get("citations", []),
        grounding_status=result.get("grounding_status", "unknown"),
        provider=result.get("provider"),
        model=result.get("model"),
    )
    db.add(interaction)
    try:
        db.commit()
    except SQLAlchemyError as error:
        db.rollback()
        logger.exception("Founder assistant response could not be persisted")
        raise HTTPException(status_code=503, detail="Assistant response could not be saved") from error
    return result | {
        "id": interaction.id,
        "conversation_id": conv_id,
        "created_at": interaction.created_at.isoformat(),
    }


@router.post("/assistant/ask")
def ask_grounded_assistant(
    payload: AssistantQuestion, user: CurrentUser, db: Db,
    documents: DocumentStoreDependency,
):
    rate_limiter.check(f"assistant:{user.id}", limit=30, window_seconds=60)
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
    is_policy_definition = (
        any(kw in question for kw in ("privacy", "consent", "erase", "export"))
        or (
            any(prefix in question for prefix in ("what does", "what is ", "meaning", "explain ", "define "))
            and not any(action in question for action in ("my ", "review ", "analyze ", "find ", "check "))
        )
    )
    if not payload.agent_type and (user.role != "founder" or is_policy_definition):
        for terms, answer, citation in answers:
            if any(term in question for term in terms):
                return _persist_founder_assistant_response(user, db, payload.question, {
                    "answer": answer,
                    "citations": [citation],
                    "grounding_status": "attributable_platform_policy",
                    "ai_available": get_ai_provider_status()["configured"],
                    "agent_type": "general_assistant",
                    "mode": "attributable_platform_policy",
                }, conversation_id=payload.conversation_id)
    if user.role == "founder":
        try:
            routed = answer_routed_founder_question(
                db,
                user,
                documents,
                payload.question,
                conversation_id=payload.conversation_id,
                requested_agent=payload.agent_type,
            )
            if routed is not None:
                saved_resp = _persist_founder_assistant_response(
                    user, db, payload.question, routed, conversation_id=payload.conversation_id
                )
                notify_user(
                    db,
                    user.id,
                    title="AI Agent analysis completed",
                    body=f"Prepared grounded response for: {payload.question[:90]}",
                    category="ai_agents",
                    priority="normal",
                    action_url="/founder/agent",
                    event_key=f"founder_ai:{user.id}:{hashlib.sha256((payload.question + str(routed.get('answer', '')[:64])).encode()).hexdigest()[:16]}",
                    commit=True,
                )
                return saved_resp
        except AIProviderRequestError as error:
            notify_user(
                db,
                user.id,
                title="AI Agent execution failed",
                body=str(error)[:240],
                category="ai_agents",
                priority="high",
                action_url="/founder/agent",
                event_key=f"founder_ai_fail:{user.id}:{hashlib.sha256((payload.question + str(error)[:64]).encode()).hexdigest()[:16]}",
                commit=True,
            )
            raise HTTPException(status_code=503, detail=str(error)) from error
    return _persist_founder_assistant_response(user, db, payload.question, {
        "answer": "No attributable platform data answers that question. Market facts, funding outcomes, and investment advice are not inferred.",
        "citations": [],
        "grounding_status": "insufficient_attributable_data",
        "ai_available": False,
        "agent_type": payload.agent_type or "general_assistant",
        "mode": "insufficient_attributable_data",
    }, conversation_id=payload.conversation_id)


@router.get("/founders/me/assistant/history")
def get_founder_assistant_history(
    user: Founder,
    db: Db,
    limit: int = Query(default=50, ge=1, le=100),
    conversation_id: str | None = Query(default=None, max_length=64),
):
    stmt = select(FounderAssistantInteraction).where(
        FounderAssistantInteraction.founder_id == user.id
    )
    if conversation_id:
        stmt = stmt.where(FounderAssistantInteraction.conversation_id == conversation_id)
    items = db.scalars(
        stmt.order_by(FounderAssistantInteraction.created_at.desc()).limit(limit)
    ).all()
    items.reverse()
    return [{
        "id": item.id,
        "conversation_id": item.conversation_id,
        "agent_type": item.agent_type,
        "mode": item.mode,
        "question": item.question,
        "answer": item.answer,
        "citations": item.citations or [],
        "grounding_status": item.grounding_status,
        "provider": item.provider,
        "model": item.model,
        "created_at": item.created_at.isoformat(),
    } for item in items]


@router.get("/founders/me/assistant/conversations")
def list_founder_assistant_conversations(user: Founder, db: Db, limit: int = Query(default=20, ge=1, le=50)):
    items = db.scalars(
        select(FounderAssistantInteraction)
        .where(FounderAssistantInteraction.founder_id == user.id)
        .order_by(FounderAssistantInteraction.created_at.desc())
        .limit(200)
    ).all()
    grouped: dict[str, dict] = {}
    for item in items:
        cid = item.conversation_id or item.id
        if cid not in grouped:
            grouped[cid] = {
                "conversation_id": cid,
                "last_question": item.question,
                "agent_type": item.agent_type or "general_assistant",
                "message_count": 0,
                "updated_at": item.created_at.isoformat(),
            }
        grouped[cid]["message_count"] += 1
    return list(grouped.values())[:limit]


@router.get("/founders/me/agents")
def list_founder_agents(user: Founder):
    del user
    return {
        "agents": FOUNDER_AGENT_DEFINITIONS,
        "provider_status": get_ai_provider_status(),
    }


@router.post("/founders/me/agents/{agent_type}/run", status_code=status.HTTP_201_CREATED)
def run_founder_agent_endpoint(
    agent_type: str,
    user: Founder,
    db: Db,
    documents: DocumentStoreDependency,
    payload: FounderAgentRunRequest = FounderAgentRunRequest(),
):
    if agent_type not in FOUNDER_AGENT_MAP:
        raise HTTPException(status_code=404, detail="Unknown founder AI agent")
    rate_limiter.check(f"assistant:{user.id}", limit=30, window_seconds=60)
    return execute_founder_agent(
        db,
        user,
        documents,
        agent_type,
        deck_id=payload.deck_id,
        focus=payload.focus,
        use_ai=payload.use_ai,
        trigger_prediction=payload.trigger_prediction,
        emit_notification=True,
    )


@router.get("/founders/me/agents/runs")
def list_founder_agent_runs(
    user: Founder,
    db: Db,
    agent_type: str | None = Query(default=None, max_length=48),
    limit: int = Query(default=20, ge=1, le=100),
):
    stmt = select(FounderAgentRun).where(FounderAgentRun.founder_id == user.id)
    if agent_type:
        stmt = stmt.where(FounderAgentRun.agent_type == agent_type)
    runs = db.scalars(stmt.order_by(FounderAgentRun.created_at.desc()).limit(limit)).all()
    return [serialize_agent_run(run) for run in runs]


@router.get("/founders/me/agents/runs/{run_id}")
def get_founder_agent_run(run_id: str, user: Founder, db: Db):
    run = db.get(FounderAgentRun, run_id)
    if run is None or run.founder_id != user.id:
        raise HTTPException(status_code=404, detail="Agent analysis run not found")
    return serialize_agent_run(run)


@router.get("/founders/me/ai-insights")
def list_founder_ai_insights(user: Founder, db: Db, limit: int = Query(default=12, ge=1, le=50)):
    insights = db.scalars(
        select(FounderInsight)
        .where(FounderInsight.founder_id == user.id)
        .order_by(FounderInsight.updated_at.desc())
        .limit(limit)
    ).all()
    return [serialize_founder_insight(item) for item in insights]


@router.post("/founders/me/ai-insights/refresh")
def refresh_founder_ai_insights(user: Founder, db: Db, documents: DocumentStoreDependency):
    rate_limiter.check(f"assistant:{user.id}", limit=30, window_seconds=60)
    for agent_key in (
        "pitch_deck_reviewer",
        "financial_analyst",
        "business_growth",
        "fundraising_advisor",
        "market_research",
        "investor_matchmaker",
        "fundability_predictor",
    ):
        execute_founder_agent(
            db,
            user,
            documents,
            agent_key,
            use_ai=False,
            trigger_prediction=False,
            emit_notification=False,
        )
    notify_user(
        db,
        user.id,
        title="Founder AI Insights refreshed",
        body="Updated persisted evidence-backed insights across all 7 Founder AI Agents.",
        category="ai_agents",
        priority="normal",
        action_url="/founder/agent",
        event_key=f"founder_insights_refresh:{user.id}:{datetime.now(timezone.utc).strftime('%Y%m%d%H%M')}",
        commit=True,
    )
    insights = db.scalars(
        select(FounderInsight)
        .where(FounderInsight.founder_id == user.id)
        .order_by(FounderInsight.updated_at.desc())
        .limit(12)
    ).all()
    return {
        "insights": [serialize_founder_insight(item) for item in insights],
    }


@router.post("/consents", status_code=status.HTTP_201_CREATED)
def grant_consent(payload: ConsentInput, user: CurrentUser, db: Db):
    allowed = {"account_storage", "product_updates", "investor_matching", "investor_discovery", "investor_profile_sharing", "company_data_storage", *FOUNDER_DEFAULT_CONSENT_PURPOSES}
    if payload.purpose not in allowed:
        raise HTTPException(status_code=422, detail="Unsupported consent purpose")
    latest = db.scalar(select(Consent).where(
        Consent.user_id == user.id, Consent.purpose == payload.purpose
    ).order_by(Consent.recorded_at.desc(), Consent.id.desc()).limit(1))
    if latest is not None and latest.granted == payload.granted:
        return {"consent_id": latest.id, "purpose": latest.purpose, "granted": latest.granted}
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
    allowed = {"account_storage", "product_updates", "investor_matching", "investor_discovery", "investor_profile_sharing", "company_data_storage", *FOUNDER_DEFAULT_CONSENT_PURPOSES}
    if purpose not in allowed:
        raise HTTPException(status_code=422, detail="Invalid consent purpose")
    latest = db.scalar(select(Consent).where(
        Consent.user_id == user.id, Consent.purpose == purpose
    ).order_by(Consent.recorded_at.desc(), Consent.id.desc()).limit(1))
    if latest is not None and not latest.granted:
        return {"purpose": purpose, "granted": False}
    consent = Consent(user_id=user.id, purpose=purpose, granted=False)
    db.add(consent)
    db.commit()
    return {"purpose": purpose, "granted": False}


def _company_dataset(
    documents: DocumentStore, user_id: str, dataset_type: str
) -> dict | None:
    try:
        return documents.find_company_dataset(user_id, dataset_type)
    except PyMongoError as error:
        logger.exception("Company data lookup failed")
        raise HTTPException(status_code=503, detail="Company data is temporarily unavailable") from error


def _investor_company_dataset(
    documents: DocumentStore, user_id: str, dataset_type: str,
    company: InvestorCompanyData | None,
) -> dict | None:
    dataset = _company_dataset(documents, user_id, dataset_type)
    if dataset is None or company is None:
        return None
    stored_company_name = dataset.get("company_name")
    if stored_company_name and stored_company_name.strip().casefold() != company.company_name.strip().casefold():
        return None
    return dataset


def _company_name_for_upload(
    db: Session, user_id: str, submitted_company_name: str | None,
) -> tuple[InvestorCompanyData, str]:
    company = db.get(InvestorCompanyData, user_id)
    if company is None:
        raise HTTPException(status_code=409, detail="Upload company details before attaching operating evidence")
    if submitted_company_name and submitted_company_name.strip().casefold() != company.company_name.strip().casefold():
        raise HTTPException(status_code=409, detail="This evidence company name does not match the company details PDF")
    return company, company.company_name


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
    result = {
        "filename": dataset["filename"],
        "company_name": dataset.get("company_name"),
        "uploaded_at": dataset["uploaded_at"],
        data_key: data,
        "record_count": len(data),
    }
    if dataset.get("data_classification"):
        result["data_classification"] = dataset["data_classification"]
    if dataset.get("ingestion_metadata"):
        result["ingestion_metadata"] = dataset["ingestion_metadata"]
    return result


@router.get("/investors/me/company-data")
def get_investor_company_data(
    user: Investor, db: Db, documents: DocumentStoreDependency
):
    company = db.get(InvestorCompanyData, user.id)
    details_available = bool(
        company and (Path(settings.upload_dir).resolve() / company.storage_key).is_file()
    )
    sales = _investor_company_dataset(documents, user.id, "sales", company)
    testimonials = _investor_company_dataset(documents, user.id, "testimonials", company)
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
    rate_limiter.check(f"upload:{user.id}", limit=30, window_seconds=60)
    _require_company_data_consent(db, user.id)
    if not company_name.strip():
        raise HTTPException(status_code=422, detail="Company name is required")
    filename = sanitize_filename(file.filename or "company-details.pdf", "company-details.pdf")
    content = await file.read(settings.max_upload_bytes + 1)
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Company details PDF exceeds the configured upload limit")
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
    user: Investor, db: Db, documents: DocumentStoreDependency,
    file: UploadFile = File(...), company_name: Annotated[str | None, Form(max_length=160)] = None,
):
    _require_company_data_consent(db, user.id)
    old_dataset = _company_dataset(documents, user.id, "sales")
    filename = sanitize_filename(file.filename or "sales.csv", "sales.csv")
    content = await file.read(settings.max_upload_bytes + 1)
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Sales file exceeds the configured upload limit")
    try:
        rows = parse_sales_csv(content)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    _company, associated_company_name = _company_name_for_upload(db, user.id, company_name)
    try:
        storage_key, _ = store_company_source(filename, file.content_type or "", content)
    except ValueError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    document = {
        "filename": filename,
        "company_name": associated_company_name,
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
    user: Investor, db: Db, documents: DocumentStoreDependency,
    file: UploadFile = File(...), company_name: Annotated[str | None, Form(max_length=160)] = None,
):
    _require_company_data_consent(db, user.id)
    old_dataset = _company_dataset(documents, user.id, "testimonials")
    filename = sanitize_filename(file.filename or "testimonials.txt", "testimonials.txt")
    content = await file.read(settings.max_upload_bytes + 1)
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Testimonial file exceeds the configured upload limit")
    try:
        items = parse_testimonials(content, filename)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    _company, associated_company_name = _company_name_for_upload(db, user.id, company_name)
    try:
        storage_key, _ = store_company_source(filename, file.content_type or "", content)
    except ValueError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    document = {
        "filename": filename,
        "company_name": associated_company_name,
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


@router.post("/founders/me/company-sales/preview")
async def preview_founder_sales(
    user: Founder,
    db: Db,
    file: UploadFile = File(...),
    mapping_json: Annotated[str | None, Form(max_length=4000)] = None,
    date_format: Annotated[str | None, Form(max_length=32)] = None,
    revenue_unit: Annotated[str | None, Form(max_length=32)] = None,
    financial_unit: Annotated[str | None, Form(max_length=32)] = None,
    allow_synthetic: Annotated[bool, Form()] = False,
):
    _require_consent(db, user.id, "document_storage")
    filename = sanitize_filename(file.filename or "sales.csv", "sales.csv")
    content = await file.read(settings.max_upload_bytes + 1)
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Sales file exceeds the configured upload limit")
    column_mapping: dict[str, str] | None = None
    if mapping_json and mapping_json.strip():
        try:
            parsed_map = json.loads(mapping_json)
            if not isinstance(parsed_map, dict):
                raise ValueError("mapping_json must be a JSON object")
            column_mapping = {str(k): str(v) for k, v in parsed_map.items() if v is not None}
        except ValueError as error:
            raise HTTPException(status_code=422, detail=f"Invalid column mapping JSON: {error}") from error
    try:
        preview = inspect_sales_csv(
            content,
            column_mapping=column_mapping,
            date_format=date_format or None,
            revenue_unit=revenue_unit or None,
            financial_unit=financial_unit or None,
            allow_synthetic=allow_synthetic,
            require_confirmed_ambiguous=False,
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    preview_out = {k: v for k, v in preview.items() if k != "rows"}
    preview_out["filename"] = filename
    preview_out["size_bytes"] = len(content)
    return preview_out


@router.post("/founders/me/company-sales", status_code=status.HTTP_201_CREATED)
async def upload_founder_sales(
    user: Founder,
    db: Db,
    documents: DocumentStoreDependency,
    file: UploadFile = File(...),
    mapping_json: Annotated[str | None, Form(max_length=4000)] = None,
    date_format: Annotated[str | None, Form(max_length=32)] = None,
    revenue_unit: Annotated[str | None, Form(max_length=32)] = None,
    financial_unit: Annotated[str | None, Form(max_length=32)] = None,
    allow_synthetic: Annotated[bool, Form()] = False,
):
    _require_consent(db, user.id, "document_storage")
    old_dataset = _company_dataset(documents, user.id, "founder_sales")
    filename = sanitize_filename(file.filename or "sales.csv", "sales.csv")
    content = await file.read(settings.max_upload_bytes + 1)
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Sales file exceeds the configured upload limit")
    column_mapping: dict[str, str] | None = None
    if mapping_json and mapping_json.strip():
        try:
            parsed_map = json.loads(mapping_json)
            if not isinstance(parsed_map, dict):
                raise ValueError("mapping_json must be a JSON object")
            column_mapping = {str(k): str(v) for k, v in parsed_map.items() if v is not None}
        except ValueError as error:
            raise HTTPException(status_code=422, detail=f"Invalid column mapping JSON: {error}") from error
    try:
        rows, ingestion_meta = parse_sales_csv_flexible(
            content,
            column_mapping=column_mapping,
            date_format=date_format or None,
            revenue_unit=revenue_unit or None,
            financial_unit=financial_unit or None,
            allow_synthetic=allow_synthetic,
        )
    except ValueError as error:
        notify_user(
            db,
            user.id,
            title="Sales CSV upload failed",
            body=f"{filename}: {error}",
            category="sales",
            priority="high",
            action_url="/founder/documents",
            event_key=f"sales_fail:{user.id}:{hashlib.sha256(content).hexdigest()[:16]}",
            commit=True,
        )
        raise HTTPException(status_code=422, detail=str(error)) from error
    try:
        storage_key, _ = store_company_source(filename, file.content_type or "", content)
    except ValueError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    dataset = {
        "filename": filename,
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
        "storage_key": storage_key,
        "rows": rows,
        "data_classification": ingestion_meta.get("data_classification", "founder_reported"),
        "ingestion_metadata": ingestion_meta,
    }
    try:
        _save_company_dataset(documents, user.id, "founder_sales", dataset)
    except HTTPException:
        delete_upload(storage_key)
        raise
    if old_dataset and old_dataset.get("storage_key"):
        delete_upload(old_dataset["storage_key"])
    notify_user(
        db,
        user.id,
        title="Sales data updated",
        body=f"Saved {len(rows)} monthly sales periods from {filename}.",
        category="sales",
        priority="normal",
        action_url="/founder/dashboard",
        event_key=f"sales_ok:{user.id}:{hashlib.sha256(content).hexdigest()[:16]}",
        commit=True,
    )
    return {
        "filename": filename,
        "record_count": len(rows),
        "data_classification": ingestion_meta.get("data_classification", "founder_reported"),
        "fiscal_years": ingestion_meta.get("fiscal_years", []),
        "missing_month_count": ingestion_meta.get("missing_month_count", 0),
        "effective_date_format": ingestion_meta.get("effective_date_format"),
        "revenue_unit": ingestion_meta.get("revenue_unit"),
    }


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
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Testimonial file exceeds the configured upload limit")
    try:
        items = parse_testimonials(content, filename)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    try:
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
    sales = _investor_company_dataset(documents, user.id, "sales", company)
    testimonials = _investor_company_dataset(documents, user.id, "testimonials", company)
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
    rate_limiter.check(f"assistant:{user.id}", limit=30, window_seconds=60)
    _require_consent(db, user.id, "account_storage")
    question = payload.question.strip()
    lowered = question.casefold()

    # Match-related Agent shortcuts must use the investor's explicitly
    # refreshed, persisted matches. Asking a question never recalculates or
    # persists compatibility results as a side effect.
    if any(term in lowered for term in ("match", "investment thesis", "investment preference", "compatible startup")):
        _require_consent(db, user.id, "investor_matching")
        _require_consent(db, user.id, "investor_discovery")
        preference = db.get(InvestorPreference, user.id)
        if preference is None:
            raise HTTPException(status_code=409, detail="Save investment preferences before using startup matching insights")
        preference_summary = {
            "stages": preference.stages or [],
            "subsectors": preference.subsectors or [],
            "geographies": preference.geographies or [],
            "ticket_min_inr": str(preference.ticket_min) if preference.ticket_min is not None else None,
            "ticket_max_inr": str(preference.ticket_max) if preference.ticket_max is not None else None,
            "thesis_terms": preference.thesis_terms or [],
        }
        saved = db.scalars(select(InvestorMatch).where(
            InvestorMatch.investor_id == user.id
        ).order_by(InvestorMatch.compatibility_score.desc(), InvestorMatch.startup_id)).all()
        eligible_matches = _investor_match_response(db, user.id, saved)
        if any(term in lowered for term in ("how", "explain", "preference", "thesis")) and not any(
            term in lowered for term in ("which", "list", "show", "find")
        ):
            selected = ", ".join(preference_summary["subsectors"] or preference_summary["thesis_terms"] or [])
            details = f" Current sector/thesis terms: {selected}." if selected else " No sector or thesis terms are configured."
            answer = (
                "Compatibility ranking uses your saved stage, subsector, geography, ticket-size, and thesis preferences against currently public startups whose founders have granted discovery consent. "
                "It is a relative compatibility score, not investment probability. Persisted results are only updated when you explicitly refresh matches."
                + details
            )
        elif eligible_matches:
            lines = []
            for match in eligible_matches[:10]:
                reasons = "; ".join(match.get("reasons") or [])
                lines.append(
                    f"{match['name']} ({match['compatibility_score']:.1f}/100 compatibility)"
                    + (f": {reasons}" if reasons else "")
                )
            answer = "Currently persisted, eligible compatibility results: " + " | ".join(lines) + ". Scores are not investment probabilities."
        else:
            answer = "There are no persisted, currently eligible matches. Review your saved preferences and use the explicit Refresh Matches action in Discover; this question does not calculate or save matches."
        result = {
            "answer": answer,
            "citations": ["investor_preferences", "investor_matches"],
            "grounding_status": "persisted_investor_preferences_and_matches",
            "ai_available": False,
            "provider": None,
            "model": None,
        }
        interaction = InvestorAssistantInteraction(
            investor_id=user.id, conversation_id=payload.conversation_id, question=question, answer=result["answer"],
            citations=result["citations"], grounding_status=result["grounding_status"],
        )
        db.add(interaction)
        db.commit()
        return result | {"id": interaction.id, "conversation_id": interaction.conversation_id, "created_at": interaction.created_at.isoformat()}

    _require_company_data_consent(db, user.id)
    company = db.get(InvestorCompanyData, user.id)
    details_available = bool(
        company and (Path(settings.upload_dir).resolve() / company.storage_key).is_file()
    )
    sales = _investor_company_dataset(documents, user.id, "sales", company)
    testimonials = _investor_company_dataset(documents, user.id, "testimonials", company)
    analysis = analyze_company_data(
        sales, testimonials, company_details_available=details_available
    )
    try:
        result = answer_investor_question(
            question,
            company if details_available else None,
            sales,
            testimonials,
            analysis,
        )
    except (AIProviderUnavailableError, AIProviderRequestError) as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    interaction = InvestorAssistantInteraction(
        investor_id=user.id,
        conversation_id=payload.conversation_id,
        question=payload.question.strip(),
        answer=result["answer"],
        citations=result.get("citations", []),
        grounding_status=result.get("grounding_status", "unknown"),
        provider=result.get("provider"),
        model=result.get("model"),
    )
    db.add(interaction)
    db.commit()
    return result | {"id": interaction.id, "conversation_id": interaction.conversation_id, "created_at": interaction.created_at.isoformat()}


@router.get("/investors/me/assistant/history")
def get_investor_assistant_history(
    user: Investor,
    db: Db,
    limit: int = Query(default=50, ge=1, le=100),
    conversation_id: str | None = Query(default=None, max_length=64),
):
    stmt = select(InvestorAssistantInteraction).where(InvestorAssistantInteraction.investor_id == user.id)
    if conversation_id:
        stmt = stmt.where(InvestorAssistantInteraction.conversation_id == conversation_id)
    interactions = db.scalars(
        stmt.order_by(InvestorAssistantInteraction.created_at.desc()).limit(limit)
    ).all()
    return [{
        "id": item.id,
        "conversation_id": item.conversation_id,
        "question": item.question,
        "answer": item.answer,
        "citations": item.citations or [],
        "grounding_status": item.grounding_status,
        "provider": item.provider,
        "model": item.model,
        "created_at": item.created_at.isoformat(),
    } for item in interactions]


def _serialize_analysis(record: InvestorDocumentAnalysis) -> dict:
    return {
        "id": record.id,
        "title": record.title,
        "input_mode": record.input_mode,
        "filename": record.filename,
        "content_type": record.content_type,
        "size_bytes": record.size_bytes,
        "status": record.status,
        "result": record.result,
        "error_message": record.error_message,
        "provider": record.provider,
        "model": record.model,
        "created_at": record.created_at.isoformat(),
        "completed_at": record.completed_at.isoformat() if record.completed_at else None,
    }


@router.post("/investors/me/document-analyses", status_code=status.HTTP_202_ACCEPTED)
async def create_investor_document_analysis(
    user: Investor,
    db: Db,
    title: str = Form(default=""),
    input_mode: str = Form(default="upload"),
    details: str = Form(default=""),
    file: UploadFile | None = File(default=None),
):
    rate_limiter.check(f"doc_analysis:{user.id}", limit=20, window_seconds=60)
    _require_consent(db, user.id, "account_storage")
    mode = input_mode.strip().lower() if input_mode in {"upload", "link", "details"} else "upload"
    storage_key = None
    filename = None
    content_type = None
    size_bytes = None
    extracted_text = None
    resolved_title = title.strip()[:200]

    if mode == "upload":
        if file is None:
            raise HTTPException(status_code=422, detail="Select a document file to analyze.")
        filename = sanitize_filename(file.filename or "document.pdf", "document.pdf")
        max_bytes = 50 * 1024 * 1024
        content = await file.read(max_bytes + 1)
        if len(content) > max_bytes:
            raise HTTPException(status_code=413, detail="Uploaded document exceeds the 50 MB limit.")
        try:
            ext = validate_analysis_upload(filename, content)
        except DocumentValidationError as error:
            raise HTTPException(status_code=415, detail=str(error)) from error
        storage_key = save_bytes(ext, content)
        content_type = file.content_type or "application/octet-stream"
        size_bytes = len(content)
        if not resolved_title:
            resolved_title = filename
    else:
        cleaned_details = details.strip()
        if len(cleaned_details) < 10:
            raise HTTPException(status_code=422, detail="Provide at least 10 characters of startup details or URL context.")
        extracted_text = cleaned_details[:100000]
        if not resolved_title:
            resolved_title = cleaned_details[:80]

    record = InvestorDocumentAnalysis(
        user_id=user.id,
        title=resolved_title or "Document Analysis",
        input_mode=mode,
        filename=filename,
        storage_key=storage_key,
        content_type=content_type,
        size_bytes=size_bytes,
        status="queued",
        extracted_text=extracted_text,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    import os
    if os.getenv("PYTEST_CURRENT_TEST") or not settings.redis_url:
        process_document_analysis(record.id, db=db)
        db.refresh(record)
    else:
        try:
            run_investor_document_analysis.delay(record.id)
        except Exception:
            process_document_analysis(record.id, db=db)
            db.refresh(record)
    return _serialize_analysis(record)


@router.get("/investors/me/document-analyses")
def list_investor_document_analyses(user: Investor, db: Db):
    rows = db.scalars(
        select(InvestorDocumentAnalysis)
        .where(InvestorDocumentAnalysis.user_id == user.id)
        .order_by(InvestorDocumentAnalysis.created_at.desc())
        .limit(50)
    ).all()
    return [_serialize_analysis(row) for row in rows]


@router.get("/investors/me/document-analyses/{analysis_id}")
def get_investor_document_analysis(analysis_id: str, user: Investor, db: Db):
    row = db.get(InvestorDocumentAnalysis, analysis_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document analysis not found")
    return _serialize_analysis(row)


@router.post("/investors/me/document-analyses/{analysis_id}/retry", status_code=status.HTTP_202_ACCEPTED)
def retry_investor_document_analysis(analysis_id: str, user: Investor, db: Db):
    rate_limiter.check(f"doc_analysis:{user.id}", limit=20, window_seconds=60)
    row = db.get(InvestorDocumentAnalysis, analysis_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document analysis not found")
    if row.status in {"completed", "queued", "processing"}:
        return _serialize_analysis(row)
    row.status = "queued"
    row.error_message = None
    row.result = None
    row.completed_at = None
    db.commit()
    db.refresh(row)
    import os
    if os.getenv("PYTEST_CURRENT_TEST") or not settings.redis_url:
        process_document_analysis(row.id, db=db)
        db.refresh(row)
    else:
        try:
            run_investor_document_analysis.delay(row.id)
        except Exception:
            process_document_analysis(row.id, db=db)
            db.refresh(row)
    return _serialize_analysis(row)


@router.post("/investors/me/saved-reports", status_code=status.HTTP_201_CREATED)
def create_investor_saved_report(payload: dict, user: Investor, db: Db):
    _require_consent(db, user.id, "account_storage")
    analysis_id = payload.get("analysis_id")
    analysis = db.get(InvestorDocumentAnalysis, analysis_id) if analysis_id else None
    if analysis is None or analysis.user_id != user.id:
        raise HTTPException(status_code=404, detail="Completed document analysis not found")
    if analysis.status != "completed" or not analysis.result:
        raise HTTPException(status_code=409, detail="Analysis must be completed before saving a report")
    existing = db.scalar(
        select(InvestorSavedReport).where(
            InvestorSavedReport.user_id == user.id,
            InvestorSavedReport.analysis_id == analysis.id,
        )
    )
    if existing is not None:
        return {
            "id": existing.id,
            "analysis_id": existing.analysis_id,
            "title": existing.title,
            "company_name": existing.company_name,
            "size_bytes": existing.size_bytes,
            "created_at": existing.created_at.isoformat(),
        }
    title = str(payload.get("title") or f"{analysis.title} — Report")[:200]
    company_name = str(payload.get("company_name") or analysis.filename or analysis.title)[:160]
    pdf_bytes = render_analysis_report_pdf(title, company_name, analysis.result)
    pdf_key = save_bytes(".pdf", pdf_bytes)
    report = InvestorSavedReport(
        user_id=user.id,
        analysis_id=analysis.id,
        title=title,
        company_name=company_name,
        report_data=analysis.result,
        pdf_storage_key=pdf_key,
        size_bytes=len(pdf_bytes),
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return {
        "id": report.id,
        "analysis_id": report.analysis_id,
        "title": report.title,
        "company_name": report.company_name,
        "size_bytes": report.size_bytes,
        "created_at": report.created_at.isoformat(),
    }


@router.get("/investors/me/saved-reports")
def list_investor_saved_reports(user: Investor, db: Db):
    rows = db.scalars(
        select(InvestorSavedReport)
        .where(InvestorSavedReport.user_id == user.id)
        .order_by(InvestorSavedReport.created_at.desc())
        .limit(50)
    ).all()
    return [{
        "id": row.id,
        "analysis_id": row.analysis_id,
        "title": row.title,
        "company_name": row.company_name,
        "size_bytes": row.size_bytes,
        "created_at": row.created_at.isoformat(),
    } for row in rows]


@router.get("/investors/me/saved-reports/{report_id}/download")
def download_investor_saved_report(report_id: str, user: Investor, db: Db):
    row = db.get(InvestorSavedReport, report_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(status_code=404, detail="Saved report not found")
    try:
        path = resolve_upload_path(row.pdf_storage_key)
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Saved report file unavailable") from error
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Saved report file unavailable")
    safe_name = sanitize_filename(f"{row.title}.pdf", "analysis-report.pdf")
    return FileResponse(path, media_type="application/pdf", filename=safe_name, headers={"Cache-Control": "private, no-store"})


@router.get("/investors/me/documents")
def list_investor_uploaded_documents(user: Investor, db: Db):
    rows = db.scalars(
        select(InvestorUploadedDocument)
        .where(InvestorUploadedDocument.user_id == user.id)
        .order_by(InvestorUploadedDocument.created_at.desc())
    ).all()
    return [{
        "id": row.id,
        "category": row.category,
        "company_name": row.company_name,
        "filename": row.filename,
        "content_type": row.content_type,
        "size_bytes": row.size_bytes,
        "notes": row.notes,
        "created_at": row.created_at.isoformat(),
    } for row in rows]


@router.post("/investors/me/documents", status_code=status.HTTP_201_CREATED)
async def upload_investor_document(
    user: Investor,
    db: Db,
    category: str = Form(default="pitch_deck"),
    company_name: str = Form(default=""),
    notes: str = Form(default=""),
    file: UploadFile = File(...),
):
    _require_consent(db, user.id, "account_storage")
    allowed_categories = {"pitch_deck", "financials", "term_sheet", "due_diligence", "legal", "reports", "company_details", "sales", "testimonials"}
    cat = category.strip().lower()
    if cat not in allowed_categories:
        raise HTTPException(status_code=422, detail=f"Unsupported document category '{cat}'.")
    filename = sanitize_filename(file.filename or "document.pdf", "document.pdf")
    max_bytes = 50 * 1024 * 1024
    content = await file.read(max_bytes + 1)
    if len(content) > max_bytes:
        raise HTTPException(status_code=413, detail="Uploaded document exceeds the 50 MB limit.")
    try:
        ext = validate_analysis_upload(filename, content)
    except DocumentValidationError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    storage_key = save_bytes(ext, content)
    doc = InvestorUploadedDocument(
        user_id=user.id,
        category=cat,
        company_name=company_name.strip()[:160],
        filename=filename,
        storage_key=storage_key,
        content_type=file.content_type or "application/octet-stream",
        size_bytes=len(content),
        notes=notes.strip()[:1000],
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return {
        "id": doc.id,
        "category": doc.category,
        "company_name": doc.company_name,
        "filename": doc.filename,
        "content_type": doc.content_type,
        "size_bytes": doc.size_bytes,
        "notes": doc.notes,
        "created_at": doc.created_at.isoformat(),
    }


@router.get("/investors/me/documents/{document_id}/download")
def download_investor_uploaded_document(document_id: str, user: Investor, db: Db):
    doc = db.get(InvestorUploadedDocument, document_id)
    if doc is None or doc.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document not found")
    try:
        path = resolve_upload_path(doc.storage_key)
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Document file unavailable") from error
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Document file unavailable")
    return FileResponse(path, media_type=doc.content_type or "application/octet-stream", filename=doc.filename, headers={"Cache-Control": "private, no-store"})


@router.delete("/investors/me/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_investor_uploaded_document(document_id: str, user: Investor, db: Db):
    doc = db.get(InvestorUploadedDocument, document_id)
    if doc is None or doc.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document not found")
    key = doc.storage_key
    db.delete(doc)
    db.commit()
    delete_upload(key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/currency/rates")
def read_currency_rates(refresh: bool = Query(default=False)):
    return get_inr_fx_rates(force_refresh=refresh)


@router.get("/founders/me/milestones")
def list_founder_milestones(user: Founder, db: Db):
    rows = db.scalars(
        select(StartupMilestone).where(StartupMilestone.founder_id == user.id).order_by(StartupMilestone.due_date.asc())
    ).all()
    return [{
        "id": row.id,
        "startup_id": row.startup_id,
        "category": row.category,
        "title": row.title,
        "description": row.description,
        "due_date": row.due_date.isoformat() if row.due_date else None,
        "status": row.status,
        "investor_visible": row.investor_visible,
    } for row in rows]


@router.post("/founders/me/milestones", status_code=status.HTTP_201_CREATED)
def create_founder_milestone(payload: dict, user: Founder, db: Db):
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    if startup is None:
        raise HTTPException(status_code=404, detail="Create a startup profile before adding milestones")
    title = str(payload.get("title") or "").strip()[:160]
    if len(title) < 2:
        raise HTTPException(status_code=422, detail="Milestone title is required")
    due_raw = payload.get("due_date")
    due_dt = datetime.fromisoformat(str(due_raw).replace("Z", "+00:00")) if due_raw else None
    row = StartupMilestone(
        startup_id=startup.id,
        founder_id=user.id,
        category=str(payload.get("category") or "fundraising")[:40],
        title=title,
        description=str(payload.get("description") or "")[:2000],
        due_date=due_dt,
        status=str(payload.get("status") or "planned")[:24],
        investor_visible=bool(payload.get("investor_visible", True)),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "startup_id": row.startup_id,
        "category": row.category,
        "title": row.title,
        "description": row.description,
        "due_date": row.due_date.isoformat() if row.due_date else None,
        "status": row.status,
        "investor_visible": row.investor_visible,
    }


@router.patch("/founders/me/milestones/{milestone_id}")
def update_founder_milestone(milestone_id: str, payload: dict, user: Founder, db: Db):
    row = db.get(StartupMilestone, milestone_id)
    if row is None or row.founder_id != user.id:
        raise HTTPException(status_code=404, detail="Milestone not found")
    if "status" in payload:
        row.status = str(payload["status"])[:24]
    if "title" in payload and str(payload["title"]).strip():
        row.title = str(payload["title"]).strip()[:160]
    if "investor_visible" in payload:
        row.investor_visible = bool(payload["investor_visible"])
    row.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": row.id, "status": row.status, "title": row.title, "investor_visible": row.investor_visible}


@router.delete("/founders/me/milestones/{milestone_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_founder_milestone(milestone_id: str, user: Founder, db: Db):
    row = db.get(StartupMilestone, milestone_id)
    if row is None or row.founder_id != user.id:
        raise HTTPException(status_code=404, detail="Milestone not found")
    db.delete(row)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/investors/me/portfolio/milestones")
def list_investor_portfolio_milestones(user: Investor, db: Db):
    tx_ids = set(db.scalars(select(InvestorInvestmentTransaction.startup_id).where(InvestorInvestmentTransaction.investor_id == user.id)).all())
    watch_ids = set(db.scalars(select(InvestorWatchlistItem.startup_id).where(InvestorWatchlistItem.investor_id == user.id)).all())
    startup_ids = list(tx_ids | watch_ids)
    if not startup_ids:
        return []
    rows = db.scalars(
        select(StartupMilestone)
        .where(StartupMilestone.startup_id.in_(startup_ids), StartupMilestone.investor_visible.is_(True))
        .order_by(StartupMilestone.due_date.asc())
    ).all()
    startups = {s.id: s.name for s in db.scalars(select(Startup).where(Startup.id.in_(startup_ids))).all()}
    return [{
        "id": r.id,
        "startup_id": r.startup_id,
        "startup_name": startups.get(r.startup_id, "Startup"),
        "category": r.category,
        "title": r.title,
        "description": r.description,
        "due_date": r.due_date.isoformat() if r.due_date else None,
        "status": r.status,
    } for r in rows]


@router.get("/oauth/providers")
def oauth_provider_status():
    return {
        "google": {
            "configured": bool(settings.google_client_id and settings.google_client_secret),
            "redirect_uri": settings.google_redirect_uri,
            "scopes": ["openid", "email", "profile"],
        },
        "linkedin": {
            "configured": bool(settings.linkedin_client_id and settings.linkedin_client_secret),
            "redirect_uri": settings.linkedin_redirect_uri,
            "scopes": ["openid", "profile", "email"],
        },
    }


@router.get("/oauth/connections")
def list_oauth_connections(user: CurrentUser, db: Db):
    rows = db.scalars(select(OAuthConnection).where(OAuthConnection.user_id == user.id)).all()
    return [{"provider": r.provider, "provider_email": r.provider_email, "connected_at": r.created_at.isoformat()} for r in rows]


@router.get("/oauth/{provider}/authorize")
def oauth_authorize_url(provider: str, user: CurrentUser):
    prov = provider.strip().lower()
    if prov == "google":
        if not (settings.google_client_id and settings.google_client_secret):
            raise HTTPException(status_code=503, detail="Google OAuth is not configured: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.")
        state = secrets.token_urlsafe(24)
        return {
            "provider": "google",
            "state": state,
            "authorization_url": (
                f"https://accounts.google.com/o/oauth2/v2/auth?client_id={settings.google_client_id}"
                f"&redirect_uri={settings.google_redirect_uri}&response_type=code&scope=openid%20email%20profile&state={state}"
            ),
        }
    if prov == "linkedin":
        if not (settings.linkedin_client_id and settings.linkedin_client_secret):
            raise HTTPException(status_code=503, detail="LinkedIn OAuth is not configured: set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET.")
        state = secrets.token_urlsafe(24)
        return {
            "provider": "linkedin",
            "state": state,
            "authorization_url": (
                f"https://www.linkedin.com/oauth/v2/authorization?client_id={settings.linkedin_client_id}"
                f"&redirect_uri={settings.linkedin_redirect_uri}&response_type=code&scope=openid%20profile%20email&state={state}"
            ),
        }
    raise HTTPException(status_code=404, detail="Unsupported OAuth provider")


@router.delete("/oauth/connections/{provider}", status_code=status.HTTP_204_NO_CONTENT)
def unlink_oauth_connection(provider: str, user: CurrentUser, db: Db):
    row = db.scalar(select(OAuthConnection).where(OAuthConnection.user_id == user.id, OAuthConnection.provider == provider.lower()))
    if row is None:
        raise HTTPException(status_code=404, detail="OAuth connection not found")
    db.delete(row)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/data-ecosystem/explorer")
def explore_external_datasets(
    user: CurrentUser,
    db: Db,
    classification: str = Query(default=""),
    q: str = Query(default=""),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    datasets = db.scalars(select(ExternalDataset).order_by(ExternalDataset.imported_at.desc())).all()
    rec_stmt = select(ExternalRecord)
    if classification:
        rec_stmt = rec_stmt.where(ExternalRecord.data_classification == classification)
    if q.strip():
        like = f"%{q.strip()}%"
        rec_stmt = rec_stmt.where((ExternalRecord.name.ilike(like)) | (ExternalRecord.sector.ilike(like)) | (ExternalRecord.geography.ilike(like)))
    all_matching = db.scalars(rec_stmt.order_by(ExternalRecord.imported_at.desc())).all()
    start = (page - 1) * page_size
    items = all_matching[start:start + page_size]
    return {
        "total_datasets": len(datasets),
        "total_records": len(all_matching),
        "datasets": [{
            "id": d.id,
            "source_id": d.source_id,
            "source_name": d.source_name,
            "source_url": d.source_url,
            "licence": d.licence,
            "dataset_version": d.dataset_version,
            "data_classification": d.data_classification,
            "status": d.status,
            "record_count": d.record_count,
            "failed_count": d.failed_count,
            "quality_score": float(d.quality_score) if d.quality_score is not None else None,
            "imported_at": d.imported_at.isoformat(),
        } for d in datasets],
        "records": [{
            "id": r.id,
            "source_id": r.source_id,
            "source_name": r.source_name,
            "licence": r.licence,
            "record_type": r.record_type,
            "data_classification": r.data_classification,
            "name": r.name,
            "sector": r.sector,
            "stage": r.stage,
            "geography": r.geography,
            "amount_inr": float(r.amount_inr) if r.amount_inr is not None else None,
            "original_amount": float(r.original_amount) if r.original_amount is not None else None,
            "original_currency": r.original_currency,
            "payload": r.payload,
        } for r in items],
    }


@router.post("/data-ecosystem/import", status_code=status.HTTP_201_CREATED)
async def import_external_dataset(
    user: SupportOperator,
    db: Db,
    source_id: str = Form(...),
    source_name: str = Form(...),
    source_url: str = Form(default="internal://upload"),
    licence: str = Form(...),
    dataset_version: str = Form(default="1.0.0"),
    data_classification: str = Form(default="public_external"),
    record_type: str = Form(default="company"),
    file: UploadFile = File(...),
):
    if data_classification not in {"public_external", "synthetic_demo", "research_training"}:
        raise HTTPException(status_code=422, detail="Invalid data_classification")
    content = await file.read(20 * 1024 * 1024)
    try:
        rows = parse_uploaded_dataset(file.filename or "dataset.json", content)
    except ValueError as err:
        raise HTTPException(status_code=422, detail=str(err)) from err
    ds = ingest_records(
        db,
        source_id=source_id.strip()[:80],
        source_name=source_name.strip()[:160],
        source_url=source_url.strip()[:512],
        licence=licence.strip()[:120],
        attribution=f"Imported by operator {user.id}",
        dataset_version=dataset_version.strip()[:64],
        data_classification=data_classification,
        record_type=record_type.strip()[:40],
        rows=rows,
    )
    return {"id": ds.id, "record_count": ds.record_count, "failed_count": ds.failed_count, "quality_score": float(ds.quality_score or 0)}


@router.get("/data-ecosystem/datasets/{dataset_id}/export")
def export_external_dataset(dataset_id: str, user: CurrentUser, db: Db):
    ds = db.get(ExternalDataset, dataset_id)
    if ds is None:
        raise HTTPException(status_code=404, detail="Dataset not found")
    if "nc" in ds.licence.lower():
        raise HTTPException(status_code=403, detail="Export restricted: non-commercial dataset cannot be exported in commercial workflows.")
    records = db.scalars(select(ExternalRecord).where(ExternalRecord.dataset_id == ds.id)).all()
    return {
        "dataset": {"source_name": ds.source_name, "licence": ds.licence, "attribution": ds.attribution, "version": ds.dataset_version},
        "records": [r.payload for r in records],
    }


@router.get("/demo/workspace")
def get_isolated_demo_workspace(user: CurrentUser, db: Db):
    rows = db.scalars(
        select(ExternalRecord).where(ExternalRecord.data_classification == "synthetic_demo")
    ).all()
    if not rows:
        seed_isolated_demo_workspace(db)
        rows = db.scalars(
            select(ExternalRecord).where(ExternalRecord.data_classification == "synthetic_demo")
        ).all()
    return {
        "banner": "DEMO / SIMULATED WORKSPACE — Isolated from real user portfolios and transactions.",
        "data_classification": "synthetic_demo",
        "startups": [r.payload for r in rows if r.record_type == "demo_startup"],
        "investors": [r.payload for r in rows if r.record_type == "demo_investor"],
        "funding_rounds": [r.payload for r in rows if r.record_type == "demo_funding_round"],
    }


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
            "updated_at": ticket.updated_at.isoformat(),
        }
        for ticket in tickets
    ]


def _support_ticket_detail(db: Session, ticket: SupportTicket) -> dict:
    events = db.scalars(select(SupportTicketEvent).where(
        SupportTicketEvent.ticket_id == ticket.id
    ).order_by(SupportTicketEvent.created_at.asc(), SupportTicketEvent.id.asc())).all()
    return {
        "id": ticket.id,
        "category": ticket.category,
        "subject": ticket.subject,
        "description": ticket.description,
        "context_page": ticket.context_page,
        "status": ticket.status,
        "created_at": ticket.created_at.isoformat(),
        "updated_at": ticket.updated_at.isoformat(),
        "events": [{
            "id": event.id,
            "event_type": event.event_type,
            "body": event.body,
            "previous_status": event.previous_status,
            "new_status": event.new_status,
            "created_at": event.created_at.isoformat(),
            "from_support": event.actor_user_id is not None and event.actor_user_id != ticket.user_id,
        } for event in events],
    }


def _add_support_notification(db: Session, user_id: str, title: str, body: str) -> None:
    notify_user(
        db,
        user_id,
        title=title,
        body=body,
        category="support",
        priority="normal",
        action_url="/support",
        event_key=f"support:{user_id}:{hashlib.sha256((title + body).encode()).hexdigest()[:14]}",
    )


def _notify_support_operators(db: Session, title: str, body: str) -> None:
    for operator_id in db.scalars(select(User.id).where(User.role.in_(("support", "admin")))).all():
        _add_support_notification(db, operator_id, title, body)


@router.get("/support/tickets/{ticket_id}")
def get_support_ticket(ticket_id: str, user: CurrentUser, db: Db):
    ticket = db.get(SupportTicket, ticket_id)
    if ticket is None or ticket.user_id != user.id:
        raise HTTPException(status_code=404, detail="Support ticket not found")
    return _support_ticket_detail(db, ticket)


@router.post("/support/tickets/{ticket_id}/replies", status_code=status.HTTP_201_CREATED)
def reply_to_support_ticket(
    ticket_id: str, payload: SupportTicketReplyInput, user: CurrentUser, db: Db
):
    ticket = db.get(SupportTicket, ticket_id)
    if ticket is None or ticket.user_id != user.id:
        raise HTTPException(status_code=404, detail="Support ticket not found")
    if ticket.status == "closed":
        raise HTTPException(status_code=409, detail="Closed tickets cannot receive replies")
    event = SupportTicketEvent(
        ticket_id=ticket.id, actor_user_id=user.id, event_type="customer_reply", body=payload.body,
    )
    db.add(event)
    old_status = ticket.status
    if ticket.status in {"waiting_on_customer", "resolved"}:
        ticket.status = "in_progress" if ticket.status == "waiting_on_customer" else "open"
    ticket.updated_at = datetime.now(timezone.utc)
    if ticket.status != old_status:
        db.add(SupportTicketEvent(
            ticket_id=ticket.id, actor_user_id=user.id, event_type="status_change",
            previous_status=old_status, new_status=ticket.status,
        ))
    _notify_support_operators(
        db, f"Customer replied to support ticket {ticket.id[:8]}", f"Ticket: {ticket.subject}"
    )
    db.commit()
    return {"id": event.id, "event_type": event.event_type, "created_at": event.created_at.isoformat()}


@router.get("/support/operator/tickets")
def list_operator_support_tickets(
    user: SupportOperator, db: Db,
    ticket_status: str | None = Query(default=None, alias="status"),
):
    allowed = {"open", "in_progress", "waiting_on_customer", "resolved", "closed"}
    if ticket_status is not None and ticket_status not in allowed:
        raise HTTPException(status_code=422, detail="Unsupported support ticket status filter")
    query = select(SupportTicket).order_by(SupportTicket.updated_at.desc())
    if ticket_status is not None:
        query = query.where(SupportTicket.status == ticket_status)
    tickets = db.scalars(query.limit(200)).all()
    return [{
        "id": ticket.id, "user_id": ticket.user_id, "category": ticket.category,
        "subject": ticket.subject, "description": ticket.description,
        "context_page": ticket.context_page, "status": ticket.status,
        "created_at": ticket.created_at.isoformat(), "updated_at": ticket.updated_at.isoformat(),
    } for ticket in tickets]


@router.get("/support/operator/tickets/{ticket_id}")
def get_operator_support_ticket(ticket_id: str, user: SupportOperator, db: Db):
    ticket = db.get(SupportTicket, ticket_id)
    if ticket is None:
        raise HTTPException(status_code=404, detail="Support ticket not found")
    return _support_ticket_detail(db, ticket)


@router.patch("/support/operator/tickets/{ticket_id}/status")
def update_support_ticket_status(
    ticket_id: str, payload: SupportTicketStatusInput, user: SupportOperator, db: Db
):
    ticket = db.get(SupportTicket, ticket_id)
    if ticket is None:
        raise HTTPException(status_code=404, detail="Support ticket not found")
    previous = ticket.status
    if previous != payload.status:
        ticket.status = payload.status
        ticket.updated_at = datetime.now(timezone.utc)
        db.add(SupportTicketEvent(
            ticket_id=ticket.id, actor_user_id=user.id, event_type="status_change",
            previous_status=previous, new_status=payload.status,
        ))
        _add_support_notification(
            db, ticket.user_id, "Support ticket status updated",
            f"Ticket {ticket.id[:8]} is now {payload.status.replace('_', ' ')}.",
        )
        db.commit()
    return _support_ticket_detail(db, ticket)


@router.post("/support/operator/tickets/{ticket_id}/replies", status_code=status.HTTP_201_CREATED)
def operator_reply_to_support_ticket(
    ticket_id: str, payload: SupportTicketReplyInput, user: SupportOperator, db: Db
):
    ticket = db.get(SupportTicket, ticket_id)
    if ticket is None:
        raise HTTPException(status_code=404, detail="Support ticket not found")
    if ticket.status == "closed":
        raise HTTPException(status_code=409, detail="Closed tickets cannot receive replies")
    event = SupportTicketEvent(
        ticket_id=ticket.id, actor_user_id=user.id, event_type="support_reply", body=payload.body,
    )
    db.add(event)
    previous = ticket.status
    if ticket.status != "waiting_on_customer":
        ticket.status = "waiting_on_customer"
        db.add(SupportTicketEvent(
            ticket_id=ticket.id, actor_user_id=user.id, event_type="status_change",
            previous_status=previous, new_status=ticket.status,
        ))
    ticket.updated_at = datetime.now(timezone.utc)
    _add_support_notification(
        db, ticket.user_id, "Support replied to your ticket",
        f"A support operator replied to ticket {ticket.id[:8]}.",
    )
    db.commit()
    return {"id": event.id, "event_type": event.event_type, "created_at": event.created_at.isoformat()}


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
    ticket.updated_at = datetime.now(timezone.utc)
    _add_support_notification(
        db, user.id, f"Support ticket recorded: {payload.subject}",
        f"Category: {payload.category}. Status: open.",
    )
    _notify_support_operators(
        db, "New support ticket received", f"Category: {payload.category}. Subject: {payload.subject}"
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
        profile_photo_key = (profile.contact_data or {}).get("profile_photo_storage_key") if profile else None
        funding_events = db.scalars(
            select(FundingEvent).join(Startup, FundingEvent.startup_id == Startup.id)
            .where(Startup.founder_id == user.id)
        ).all()
        matches = db.scalars(select(InvestorMatch).where(InvestorMatch.investor_id == user.id)).all()
        assistant_history = db.scalars(select(InvestorAssistantInteraction).where(
            InvestorAssistantInteraction.investor_id == user.id
        ).order_by(InvestorAssistantInteraction.created_at.asc())).all()
        diligence_notes = db.scalars(select(InvestorDiligenceNote).where(
            InvestorDiligenceNote.investor_id == user.id
        ).order_by(InvestorDiligenceNote.created_at.asc())).all()
        document_shares = db.scalars(select(FounderDocumentShare).where(
            (FounderDocumentShare.founder_id == user.id)
            | (FounderDocumentShare.investor_id == user.id)
        ).order_by(FounderDocumentShare.created_at.asc())).all()
        support_tickets = db.scalars(select(SupportTicket).where(
            SupportTicket.user_id == user.id
        ).order_by(SupportTicket.created_at.asc())).all()
        founder_assistant_history = db.scalars(select(FounderAssistantInteraction).where(
            FounderAssistantInteraction.founder_id == user.id
        ).order_by(FounderAssistantInteraction.created_at.asc())).all()
        founder_agent_runs = db.scalars(select(FounderAgentRun).where(
            FounderAgentRun.founder_id == user.id
        ).order_by(FounderAgentRun.created_at.asc())).all()
        founder_insights = db.scalars(select(FounderInsight).where(
            FounderInsight.founder_id == user.id
        ).order_by(FounderInsight.updated_at.asc())).all()
        notification_preferences = db.scalars(select(AccountNotificationPreference).where(
            AccountNotificationPreference.user_id == user.id
        ).order_by(AccountNotificationPreference.category.asc())).all()
        account_preferences = db.get(InvestorAccountPreference, user.id)
        investor_transactions = db.scalars(select(InvestorInvestmentTransaction).where(
            InvestorInvestmentTransaction.investor_id == user.id
        ).order_by(InvestorInvestmentTransaction.transacted_at.asc())).all()
        investor_valuations = db.scalars(select(InvestorValuation).where(
            InvestorValuation.investor_id == user.id
        ).order_by(InvestorValuation.valued_at.asc())).all()
        investor_pipeline_deals = db.scalars(select(InvestorPipelineDeal).where(
            InvestorPipelineDeal.investor_id == user.id
        ).order_by(InvestorPipelineDeal.updated_at.asc())).all()
        investor_watchlist = db.scalars(select(InvestorWatchlistItem).where(
            InvestorWatchlistItem.investor_id == user.id
        ).order_by(InvestorWatchlistItem.created_at.asc())).all()
        investor_activity = db.scalars(select(InvestorActivity).where(
            InvestorActivity.investor_id == user.id
        ).order_by(InvestorActivity.created_at.asc())).all()
        founder_saved_investors = db.scalars(select(FounderSavedInvestor).where(
            FounderSavedInvestor.founder_id == user.id
        ).order_by(FounderSavedInvestor.created_at.asc())).all()
        decks = db.scalars(select(PitchDeck).where(PitchDeck.user_id == user.id)).all()
        files = []
        for deck in decks:
            path = resolve_upload_path(deck.storage_key)
            files.append({
                "filename": deck.filename,
                "content_base64": base64.b64encode(path.read_bytes()).decode() if path.exists() else None,
            })
        startup_idea_path = (
            resolve_upload_path(startup_idea.storage_key)
            if startup_idea else None
        )
        startup_idea_file = None if startup_idea is None else {
            "filename": startup_idea.filename,
            "content_base64": (
                base64.b64encode(startup_idea_path.read_bytes()).decode()
                if startup_idea_path and startup_idea_path.exists() else None
            ),
        }
        profile_photo_path = resolve_upload_path(profile_photo_key) if profile_photo_key else None
        profile_photo_file = {
            "content_base64": (
                base64.b64encode(profile_photo_path.read_bytes()).decode()
                if profile_photo_path and profile_photo_path.exists() else None
            ),
        } if profile_photo_key else None
        company_details_path = (
            resolve_upload_path(investor_company.storage_key)
            if investor_company else None
        )
        company_source_files = []
        company_documents = documents.find_user_documents(user.id)
        for document in company_documents:
            storage_key = document.get("storage_key")
            if document.get("dataset_type") in {
                "sales", "testimonials", "founder_sales", "founder_testimonials"
            } and storage_key:
                path = resolve_upload_path(storage_key)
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
                "profile_photo": profile_photo_file,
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
            "investor_assistant_history": [{
                "question": item.question,
                "answer": item.answer,
                "citations": item.citations or [],
                "grounding_status": item.grounding_status,
                "provider": item.provider,
                "model": item.model,
                "created_at": item.created_at.isoformat(),
            } for item in assistant_history],
            "founder_assistant_history": [{
                "conversation_id": item.conversation_id,
                "agent_type": item.agent_type,
                "mode": item.mode,
                "question": item.question,
                "answer": item.answer,
                "citations": item.citations or [],
                "grounding_status": item.grounding_status,
                "provider": item.provider,
                "model": item.model,
                "created_at": item.created_at.isoformat(),
            } for item in founder_assistant_history],
            "founder_agent_runs": [serialize_agent_run(item) for item in founder_agent_runs],
            "founder_insights": [serialize_founder_insight(item) for item in founder_insights],
            "notification_preferences": [{
                "category": item.category,
                "in_app_enabled": item.in_app_enabled,
                "email_enabled": item.email_enabled,
                "updated_at": item.updated_at.isoformat(),
            } for item in notification_preferences],
            "investor_account_preferences": None if account_preferences is None else {
                "theme": account_preferences.theme,
                "language": account_preferences.language,
                "currency": account_preferences.currency,
                "updated_at": account_preferences.updated_at.isoformat(),
            },
            "investor_transactions": [{
                "id": item.id,
                "startup_id": item.startup_id,
                "amount": str(item.amount),
                "currency": item.currency,
                "cost_basis": str(item.cost_basis) if item.cost_basis is not None else None,
                "transaction_type": item.transaction_type,
                "transacted_at": item.transacted_at.isoformat(),
                "source_note": item.source_note,
                "verification_status": item.verification_status,
            } for item in investor_transactions],
            "investor_valuations": [{
                "id": item.id,
                "startup_id": item.startup_id,
                "value": str(item.value),
                "currency": item.currency,
                "valued_at": item.valued_at.isoformat(),
                "source_note": item.source_note,
                "verification_status": item.verification_status,
            } for item in investor_valuations],
            "investor_pipeline_deals": [{
                "id": item.id,
                "startup_id": item.startup_id,
                "stage": item.stage,
                "note": item.note,
                "updated_at": item.updated_at.isoformat(),
            } for item in investor_pipeline_deals],
            "investor_watchlist": [{
                "id": item.id,
                "startup_id": item.startup_id,
                "created_at": item.created_at.isoformat(),
            } for item in investor_watchlist],
            "investor_activity": [{
                "id": item.id,
                "startup_id": item.startup_id,
                "activity_type": item.activity_type,
                "title": item.title,
                "detail": item.detail,
                "created_at": item.created_at.isoformat(),
            } for item in investor_activity],
            "founder_saved_investors": [{
                "investor_id": item.investor_id,
                "created_at": item.created_at.isoformat(),
            } for item in founder_saved_investors],
            "investor_diligence_notes": [{
                "startup_id": item.startup_id,
                "content": item.content,
                "created_at": item.created_at.isoformat(),
                "updated_at": item.updated_at.isoformat(),
            } for item in diligence_notes],
            "founder_document_shares": [{
                "direction": "shared_by_me" if item.founder_id == user.id else "shared_with_me",
                "document_type": item.document_type,
                "document_id": item.document_id,
                "created_at": item.created_at.isoformat(),
                "revoked_at": item.revoked_at.isoformat() if item.revoked_at else None,
            } for item in document_shares],
            "consents": [{"purpose": item.purpose, "granted": item.granted} for item in db.scalars(
                select(Consent).where(Consent.user_id == user.id)
            ).all()],
            "prediction_jobs": [{"status": job.status, "result": job.result} for job in db.scalars(
                select(PredictionJob).where(PredictionJob.user_id == user.id)
            ).all()],
            "notifications": [serialize_notification(item) for item in db.scalars(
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
                    "updated_at": item.updated_at.isoformat(),
                    "events": [{
                        "event_type": event.event_type,
                        "body": event.body,
                        "previous_status": event.previous_status,
                        "new_status": event.new_status,
                        "created_at": event.created_at.isoformat(),
                    } for event in db.scalars(select(SupportTicketEvent).where(
                        SupportTicketEvent.ticket_id == item.id
                    ).order_by(SupportTicketEvent.created_at.asc())).all()],
                }
                for item in support_tickets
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
        founder_profile = db.get(FounderProfile, user.id)
        investor_profile = db.get(InvestorProfile, user.id)
        profile_photo_key = (
            (founder_profile.contact_data or {}).get("profile_photo_storage_key")
            if founder_profile else None
        )
        investor_photo_key = (
            (investor_profile.contact_data or {}).get("profile_photo_storage_key")
            if investor_profile else None
        )
        doc_analyses = db.scalars(select(InvestorDocumentAnalysis).where(InvestorDocumentAnalysis.user_id == user.id)).all()
        saved_reports = db.scalars(select(InvestorSavedReport).where(InvestorSavedReport.user_id == user.id)).all()
        uploaded_docs = db.scalars(select(InvestorUploadedDocument).where(InvestorUploadedDocument.user_id == user.id)).all()
        company_documents = documents.find_user_documents(user.id)
        documents.erase_user_documents(user.id)
        for deck in decks:
            delete_upload(deck.storage_key)
        if company:
            delete_upload(company.storage_key)
        if startup_idea:
            delete_upload(startup_idea.storage_key)
        if profile_photo_key:
            delete_upload(profile_photo_key)
        if investor_photo_key:
            delete_upload(investor_photo_key)
        for row in doc_analyses:
            if row.storage_key:
                delete_upload(row.storage_key)
        for row in saved_reports:
            if row.pdf_storage_key:
                delete_upload(row.pdf_storage_key)
        for row in uploaded_docs:
            if row.storage_key:
                delete_upload(row.storage_key)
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
        ticket_ids = list(
            db.scalars(select(SupportTicket.id).where(SupportTicket.user_id == user.id)).all()
        )
        if ticket_ids:
            db.execute(delete(SupportTicketEvent).where(SupportTicketEvent.ticket_id.in_(ticket_ids)))
        db.execute(delete(SupportTicketEvent).where(SupportTicketEvent.actor_user_id == user.id))
        for model in (
            Consent, PredictionJob, PitchDeck, StartupIdeaDocument, Notification, SupportTicket,
            AccountNotificationPreference, EmailVerificationToken, InvestorAccountPreference,
            InvestorSavedReport, InvestorDocumentAnalysis, InvestorUploadedDocument,
            InvestorProfile, FounderProfile, InvestorPreference, InvestorCompanyData,
        ):
            db.execute(delete(model).where(model.user_id == user.id))
        db.execute(delete(FounderDocumentShare).where(
            (FounderDocumentShare.founder_id == user.id) | (FounderDocumentShare.investor_id == user.id)
        ))
        db.execute(delete(FounderSavedInvestor).where(
            (FounderSavedInvestor.founder_id == user.id) | (FounderSavedInvestor.investor_id == user.id)
        ))
        db.execute(delete(FounderInsight).where(FounderInsight.founder_id == user.id))
        db.execute(delete(FounderAgentRun).where(FounderAgentRun.founder_id == user.id))
        db.execute(delete(FounderAssistantInteraction).where(FounderAssistantInteraction.founder_id == user.id))
        for investor_model in (
            InvestorMatch, InvestorAssistantInteraction, InvestorDiligenceNote,
            InvestorInvestmentTransaction, InvestorValuation, InvestorPipelineDeal,
            InvestorWatchlistItem, InvestorActivity,
        ):
            db.execute(delete(investor_model).where(investor_model.investor_id == user.id))
        startup_ids = list(db.scalars(select(Startup.id).where(Startup.founder_id == user.id)).all())
        if startup_ids:
            db.execute(delete(FundingEvent).where(FundingEvent.startup_id.in_(startup_ids)))
            db.execute(delete(Startup).where(Startup.id.in_(startup_ids)))
        db.delete(user)
        db.commit()
    except Exception as error:
        db.rollback()
        logger.exception("Relational account erasure failed after dependent-store operations")
        raise HTTPException(status_code=503, detail="Erasure is incomplete; retry after dependent stores recover") from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)
