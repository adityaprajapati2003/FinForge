from datetime import datetime, timezone
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import BigInteger, Boolean, DateTime, Float, ForeignKey, Index, Integer, JSON, Numeric, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base

JSONType = JSON().with_variant(JSONB, "postgresql")


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(256))
    role: Mapped[str] = mapped_column(String(20), index=True)
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    token_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)



    founder_profile: Mapped["FounderProfile | None"] = relationship(back_populates="user", cascade="all, delete-orphan")
    investor_profile: Mapped["InvestorProfile | None"] = relationship(back_populates="user", cascade="all, delete-orphan")
    investor_company_data: Mapped["InvestorCompanyData | None"] = relationship(back_populates="user", cascade="all, delete-orphan")
    startup: Mapped["Startup | None"] = relationship(back_populates="founder", cascade="all, delete-orphan")
    investor_preference: Mapped["InvestorPreference | None"] = relationship(back_populates="user", cascade="all, delete-orphan")


class FounderProfile(Base):
    __tablename__ = "founder_profiles"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    display_name: Mapped[str] = mapped_column(String(120), default="")
    contact_data: Mapped[dict] = mapped_column(JSONType, default=dict)
    user: Mapped[User] = relationship(back_populates="founder_profile")


class InvestorProfile(Base):
    __tablename__ = "investor_profiles"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    display_name: Mapped[str] = mapped_column(String(120), default="")
    contact_data: Mapped[dict] = mapped_column(JSONType, default=dict)
    user: Mapped[User] = relationship(back_populates="investor_profile")


class InvestorAccountPreference(Base):
    __tablename__ = "investor_account_preferences"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    theme: Mapped[str] = mapped_column(String(16), default="Light")
    language: Mapped[str] = mapped_column(String(32), default="English")
    currency: Mapped[str] = mapped_column(String(8), default="INR")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AccountNotificationPreference(Base):
    __tablename__ = "account_notification_preferences"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    category: Mapped[str] = mapped_column(String(40), primary_key=True)
    in_app_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    email_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class EmailVerificationToken(Base):
    __tablename__ = "email_verification_tokens"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)



    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class FounderDocumentShare(Base):
    __tablename__ = "founder_document_shares"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    investor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    document_type: Mapped[str] = mapped_column(String(24))
    document_id: Mapped[str] = mapped_column(String(36), index=True)
    storage_key: Mapped[str] = mapped_column(String(512))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)



    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class InvestorCompanyData(Base):
    __tablename__ = "investor_company_data"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    company_name: Mapped[str] = mapped_column(String(160), nullable=False)
    details_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(512), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    user: Mapped[User] = relationship(back_populates="investor_company_data")


class Startup(Base):
    __tablename__ = "startups"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    stage: Mapped[str] = mapped_column(String(40))
    subsector: Mapped[str] = mapped_column(String(80))
    geography: Mapped[str] = mapped_column(String(80), default="India")
    raise_amount: Mapped[Decimal | None] = mapped_column(Numeric(20, 2), nullable=True)
    raise_amount_original: Mapped[Decimal | None] = mapped_column(Numeric(20, 8), nullable=True)
    raise_amount_original_unit: Mapped[str | None] = mapped_column(String(20), nullable=True)
    thesis: Mapped[str] = mapped_column(Text, default="")
    profile_visibility: Mapped[str] = mapped_column(String(20), default="private")
    evidence: Mapped[dict] = mapped_column(JSONType, default=dict)
    founder: Mapped[User] = relationship(back_populates="startup")


class FundingEvent(Base):
    __tablename__ = "funding_events"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    startup_id: Mapped[str] = mapped_column(ForeignKey("startups.id", ondelete="CASCADE"), index=True)
    amount: Mapped[float | None] = mapped_column(Float, nullable=True)
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    instrument: Mapped[str] = mapped_column(String(40))
    announced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    source: Mapped[str] = mapped_column(String(512))
    verification_status: Mapped[str] = mapped_column(String(24), default="unverified")


class InvestorPreference(Base):
    __tablename__ = "investor_preferences"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    stages: Mapped[list] = mapped_column(JSONType, default=list)
    subsectors: Mapped[list] = mapped_column(JSONType, default=list)
    geographies: Mapped[list] = mapped_column(JSONType, default=list)
    ticket_min: Mapped[Decimal | None] = mapped_column(Numeric(20, 2), nullable=True)
    ticket_max: Mapped[Decimal | None] = mapped_column(Numeric(20, 2), nullable=True)
    thesis_terms: Mapped[list] = mapped_column(JSONType, default=list)
    user: Mapped[User] = relationship(back_populates="investor_preference")


class InvestorMatch(Base):
    __tablename__ = "investor_matches"
    __table_args__ = (
        UniqueConstraint("investor_id", "startup_id", name="uq_investor_startup_match"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    investor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    startup_id: Mapped[str] = mapped_column(ForeignKey("startups.id", ondelete="CASCADE"), index=True)
    compatibility_score: Mapped[float] = mapped_column(Float)
    criteria: Mapped[dict] = mapped_column(JSONType, default=dict)
    reasons: Mapped[list] = mapped_column(JSONType, default=list)
    computed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class InvestorInvestmentTransaction(Base):
    __tablename__ = "investor_investment_transactions"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    investor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    startup_id: Mapped[str] = mapped_column(ForeignKey("startups.id", ondelete="CASCADE"), index=True)
    transaction_type: Mapped[str] = mapped_column(String(24))
    amount: Mapped[Decimal] = mapped_column(Numeric(20, 2))
    cost_basis: Mapped[Decimal | None] = mapped_column(Numeric(20, 2), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    transacted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    source_note: Mapped[str] = mapped_column(Text, default="")
    verification_status: Mapped[str] = mapped_column(String(24), default="unverified")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)





class InvestorValuation(Base):
    __tablename__ = "investor_valuations"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    investor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    startup_id: Mapped[str] = mapped_column(ForeignKey("startups.id", ondelete="CASCADE"), index=True)
    value: Mapped[Decimal] = mapped_column(Numeric(20, 2))
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    valued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    source_note: Mapped[str] = mapped_column(Text, default="")
    verification_status: Mapped[str] = mapped_column(String(24), default="unverified")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)





class InvestorPipelineDeal(Base):
    __tablename__ = "investor_pipeline_deals"
    __table_args__ = (UniqueConstraint("investor_id", "startup_id", name="uq_investor_pipeline_startup"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    investor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    startup_id: Mapped[str] = mapped_column(ForeignKey("startups.id", ondelete="CASCADE"), index=True)
    stage: Mapped[str] = mapped_column(String(24), default="sourced")
    note: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class InvestorWatchlistItem(Base):
    __tablename__ = "investor_watchlist_items"
    __table_args__ = (UniqueConstraint("investor_id", "startup_id", name="uq_investor_watchlist_startup"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    investor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    startup_id: Mapped[str] = mapped_column(ForeignKey("startups.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)





class InvestorActivity(Base):
    __tablename__ = "investor_activity"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    investor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    activity_type: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(160))
    detail: Mapped[str] = mapped_column(Text, default="")
    startup_id: Mapped[str | None] = mapped_column(ForeignKey("startups.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)





class InvestorAssistantInteraction(Base):
    __tablename__ = "investor_assistant_interactions"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    investor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    conversation_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    question: Mapped[str] = mapped_column(Text)
    answer: Mapped[str] = mapped_column(Text)
    citations: Mapped[list] = mapped_column(JSONType, default=list)
    grounding_status: Mapped[str] = mapped_column(String(64))
    provider: Mapped[str | None] = mapped_column(String(80), nullable=True)
    model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)





class FounderAssistantInteraction(Base):
    __tablename__ = "founder_assistant_interactions"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    conversation_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    agent_type: Mapped[str | None] = mapped_column(String(48), nullable=True, index=True)
    mode: Mapped[str | None] = mapped_column(String(32), nullable=True)
    question: Mapped[str] = mapped_column(Text)
    answer: Mapped[str] = mapped_column(Text)
    citations: Mapped[list] = mapped_column(JSONType, default=list)
    grounding_status: Mapped[str] = mapped_column(String(64))
    provider: Mapped[str | None] = mapped_column(String(80), nullable=True)
    model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class FounderAgentRun(Base):
    __tablename__ = "founder_agent_runs"
    __table_args__ = (
        Index("ix_founder_agent_runs_founder_created", "founder_id", "created_at"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    agent_type: Mapped[str] = mapped_column(String(48), index=True)
    title: Mapped[str] = mapped_column(String(160))
    status: Mapped[str] = mapped_column(String(24), default="completed", index=True)
    mode: Mapped[str] = mapped_column(String(32), default="deterministic_grounded")
    summary: Mapped[str] = mapped_column(Text, default="")
    structured_result: Mapped[dict] = mapped_column(JSONType, default=dict)
    citations: Mapped[list] = mapped_column(JSONType, default=list)
    warnings: Mapped[list] = mapped_column(JSONType, default=list)
    source_reference: Mapped[str | None] = mapped_column(String(255), nullable=True)
    provider: Mapped[str | None] = mapped_column(String(80), nullable=True)
    model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class FounderInsight(Base):
    __tablename__ = "founder_insights"
    __table_args__ = (
        UniqueConstraint("founder_id", "insight_key", name="uq_founder_insights_user_key"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    agent_type: Mapped[str] = mapped_column(String(48), index=True)
    insight_key: Mapped[str] = mapped_column(String(120))
    severity: Mapped[str] = mapped_column(String(20), default="info")
    title: Mapped[str] = mapped_column(String(160))
    detail: Mapped[str] = mapped_column(Text, default="")
    evidence_source: Mapped[str] = mapped_column(String(255), default="")
    metric_value: Mapped[str | None] = mapped_column(String(64), nullable=True)
    action_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    run_id: Mapped[str | None] = mapped_column(ForeignKey("founder_agent_runs.id", ondelete="SET NULL"), nullable=True, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)





class FounderSavedInvestor(Base):
    __tablename__ = "founder_saved_investors"
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    investor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)





class InvestorDiligenceNote(Base):
    __tablename__ = "investor_diligence_notes"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    investor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    startup_id: Mapped[str] = mapped_column(ForeignKey("startups.id", ondelete="CASCADE"), index=True)
    content: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)



    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Consent(Base):
    __tablename__ = "consents"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    purpose: Mapped[str] = mapped_column(String(80))
    granted: Mapped[bool] = mapped_column(Boolean, default=True)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PredictionJob(Base):
    __tablename__ = "prediction_jobs"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    startup_id: Mapped[str] = mapped_column(ForeignKey("startups.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(20), default="queued")
    result: Mapped[dict | None] = mapped_column(JSONType, nullable=True)
    error_code: Mapped[str | None] = mapped_column(String(80), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)





class PitchDeck(Base):
    __tablename__ = "pitch_decks"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    filename: Mapped[str] = mapped_column(String(255))
    storage_key: Mapped[str] = mapped_column(String(512))
    content_type: Mapped[str] = mapped_column(String(120))
    size_bytes: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(24), default="uploaded")


class StartupIdeaDocument(Base):
    __tablename__ = "startup_idea_documents"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(512), nullable=False)
    content_type: Mapped[str] = mapped_column(String(120), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (
        UniqueConstraint("user_id", "event_key", name="uq_notifications_user_event_key"),
        Index("ix_notifications_user_created", "user_id", "created_at"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(160))
    body: Mapped[str] = mapped_column(Text, default="")
    category: Mapped[str] = mapped_column(String(40), default="system", server_default="system")
    priority: Mapped[str] = mapped_column(String(20), default="normal", server_default="normal")
    action_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    event_key: Mapped[str | None] = mapped_column(String(120), nullable=True)
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)





class SupportTicket(Base):
    __tablename__ = "support_tickets"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    category: Mapped[str] = mapped_column(String(60))
    subject: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(Text)
    context_page: Mapped[str] = mapped_column(String(120), default="")
    status: Mapped[str] = mapped_column(String(24), default="open")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)



    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, server_default=func.now())


class SupportTicketEvent(Base):
    __tablename__ = "support_ticket_events"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    ticket_id: Mapped[str] = mapped_column(ForeignKey("support_tickets.id", ondelete="CASCADE"), index=True)
    actor_user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    event_type: Mapped[str] = mapped_column(String(24))
    body: Mapped[str | None] = mapped_column(Text, nullable=True)
    previous_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    new_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)





class InvestorDocumentAnalysis(Base):
    __tablename__ = "investor_document_analyses"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    input_mode: Mapped[str] = mapped_column(String(24), default="upload")
    filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    storage_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    content_type: Mapped[str | None] = mapped_column(String(120), nullable=True)
    size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="queued", index=True)
    extracted_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    result: Mapped[dict | None] = mapped_column(JSONType, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    provider: Mapped[str | None] = mapped_column(String(80), nullable=True)
    model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)



    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class InvestorSavedReport(Base):
    __tablename__ = "investor_saved_reports"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    analysis_id: Mapped[str | None] = mapped_column(ForeignKey("investor_document_analyses.id", ondelete="SET NULL"), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(200))
    company_name: Mapped[str] = mapped_column(String(160), default="Uploaded Startup")
    report_data: Mapped[dict] = mapped_column(JSONType, default=dict)
    pdf_storage_key: Mapped[str] = mapped_column(String(512))
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)





class InvestorUploadedDocument(Base):
    __tablename__ = "investor_uploaded_documents"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    category: Mapped[str] = mapped_column(String(40), default="company_details", index=True)
    company_name: Mapped[str] = mapped_column(String(160), default="")
    filename: Mapped[str] = mapped_column(String(255))
    storage_key: Mapped[str] = mapped_column(String(512))
    content_type: Mapped[str] = mapped_column(String(120))
    size_bytes: Mapped[int] = mapped_column(Integer)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)



class StartupMilestone(Base):
    __tablename__ = "startup_milestones"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    startup_id: Mapped[str] = mapped_column(ForeignKey("startups.id", ondelete="CASCADE"), index=True)
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    category: Mapped[str] = mapped_column(String(40), default="fundraising")
    title: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(Text, default="")
    due_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="planned")
    investor_visible: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class OAuthConnection(Base):
    __tablename__ = "oauth_connections"
    __table_args__ = (
        UniqueConstraint("user_id", "provider", name="uq_oauth_user_provider"),
        UniqueConstraint("provider", "provider_user_id", name="uq_oauth_provider_subject"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    provider: Mapped[str] = mapped_column(String(24))
    provider_user_id: Mapped[str] = mapped_column(String(160))
    provider_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ExternalDataset(Base):
    __tablename__ = "external_datasets"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    source_id: Mapped[str] = mapped_column(String(80), index=True)
    source_name: Mapped[str] = mapped_column(String(160))
    source_url: Mapped[str] = mapped_column(String(512))
    licence: Mapped[str] = mapped_column(String(120))
    attribution: Mapped[str] = mapped_column(Text, default="")
    dataset_version: Mapped[str] = mapped_column(String(64), default="1.0.0")
    data_classification: Mapped[str] = mapped_column(String(40), default="public_external", index=True)
    status: Mapped[str] = mapped_column(String(24), default="completed")
    record_count: Mapped[int] = mapped_column(Integer, default=0)
    failed_count: Mapped[int] = mapped_column(Integer, default=0)
    quality_score: Mapped[float | None] = mapped_column(Numeric(5, 2), nullable=True)
    error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    imported_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ExternalRecord(Base):
    __tablename__ = "external_records"
    __table_args__ = (UniqueConstraint("source_id", "external_record_id", "dataset_version", name="uq_ext_record_ver"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    dataset_id: Mapped[str] = mapped_column(ForeignKey("external_datasets.id", ondelete="CASCADE"), index=True)
    source_id: Mapped[str] = mapped_column(String(80), index=True)
    source_name: Mapped[str] = mapped_column(String(160))
    source_url: Mapped[str] = mapped_column(String(512))
    external_record_id: Mapped[str] = mapped_column(String(160), index=True)
    licence: Mapped[str] = mapped_column(String(120))
    dataset_version: Mapped[str] = mapped_column(String(64), default="1.0.0")
    record_type: Mapped[str] = mapped_column(String(40), index=True)
    data_classification: Mapped[str] = mapped_column(String(40), default="public_external", index=True)
    name: Mapped[str] = mapped_column(String(200), default="")
    sector: Mapped[str] = mapped_column(String(120), default="")
    stage: Mapped[str] = mapped_column(String(60), default="")
    geography: Mapped[str] = mapped_column(String(120), default="")
    amount_inr: Mapped[Decimal | None] = mapped_column(Numeric(20, 2), nullable=True)
    original_amount: Mapped[Decimal | None] = mapped_column(Numeric(20, 2), nullable=True)
    original_currency: Mapped[str | None] = mapped_column(String(12), nullable=True)
    payload: Mapped[dict] = mapped_column(JSONType, default=dict)
    imported_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class DataIngestionJob(Base):
    __tablename__ = "data_ingestion_jobs"
    __table_args__ = (
        Index("ix_data_ingestion_jobs_user_created", "user_id", "created_at"),
        Index("ix_data_ingestion_jobs_user_hash", "user_id", "sha256_hash"),
        Index("ix_data_ingestion_jobs_status", "status"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    filename: Mapped[str] = mapped_column(String(255))
    file_format: Mapped[str] = mapped_column(String(24))
    file_size_bytes: Mapped[int] = mapped_column(BigInteger, default=0)
    sha256_hash: Mapped[str] = mapped_column(String(64))
    storage_key: Mapped[str] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(32), default="uploaded")
    detected_dataset_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    recommended_destination: Mapped[str | None] = mapped_column(String(120), nullable=True)
    selected_dataset_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    selected_destination: Mapped[str | None] = mapped_column(String(120), nullable=True)
    sheet_names: Mapped[list] = mapped_column(JSONType, default=list)
    selected_sheet: Mapped[str | None] = mapped_column(String(160), nullable=True)
    row_count: Mapped[int] = mapped_column(Integer, default=0)
    valid_row_count: Mapped[int] = mapped_column(Integer, default=0)
    invalid_row_count: Mapped[int] = mapped_column(Integer, default=0)
    duplicate_row_count: Mapped[int] = mapped_column(Integer, default=0)
    data_classification: Mapped[str] = mapped_column(String(40), default="user_uploaded_unverified")
    analysis_report: Mapped[dict] = mapped_column(JSONType, default=dict)
    mapping_override: Mapped[dict] = mapped_column(JSONType, default=dict)
    import_options: Mapped[dict] = mapped_column(JSONType, default=dict)
    progress_pct: Mapped[int] = mapped_column(Integer, default=0)
    processed_rows: Mapped[int] = mapped_column(Integer, default=0)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    result_summary: Mapped[dict] = mapped_column(JSONType, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class FounderTransaction(Base):
    __tablename__ = "founder_transactions"
    __table_args__ = (
        Index("ix_founder_tx_founder_period", "founder_id", "period_month"),
        Index("ix_founder_tx_founder_fy", "founder_id", "fiscal_year"),
        Index("ix_founder_tx_job_id", "ingestion_job_id"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    ingestion_job_id: Mapped[str | None] = mapped_column(
        ForeignKey("data_ingestion_jobs.id", ondelete="SET NULL"), nullable=True
    )
    source_row_number: Mapped[int] = mapped_column(Integer, default=0)
    tx_ref: Mapped[str | None] = mapped_column(String(160), nullable=True)
    tx_date: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    period_month: Mapped[str] = mapped_column(String(7))
    fiscal_year: Mapped[str] = mapped_column(String(12))
    amount_inr: Mapped[Decimal] = mapped_column(Numeric(18, 2))
    original_amount: Mapped[Decimal | None] = mapped_column(Numeric(18, 4), nullable=True)
    original_currency: Mapped[str] = mapped_column(String(12), default="INR")
    customer_ref: Mapped[str | None] = mapped_column(String(160), nullable=True)
    category: Mapped[str | None] = mapped_column(String(80), nullable=True)
    tx_status: Mapped[str | None] = mapped_column(String(40), nullable=True)
    data_classification: Mapped[str] = mapped_column(String(40), default="user_uploaded_unverified")
    source_metadata: Mapped[dict | None] = mapped_column(JSONType, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class FounderTransactionAggregate(Base):
    __tablename__ = "founder_transaction_aggregates"
    __table_args__ = (
        UniqueConstraint("founder_id", "ingestion_job_id", "period_month", name="uq_founder_tx_agg_job_period"),
        Index("ix_founder_tx_agg_founder_period", "founder_id", "period_month"),
        Index("ix_founder_tx_agg_founder_fy", "founder_id", "fiscal_year"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    ingestion_job_id: Mapped[str] = mapped_column(ForeignKey("data_ingestion_jobs.id", ondelete="CASCADE"))
    period_month: Mapped[str] = mapped_column(String(7))
    fiscal_year: Mapped[str] = mapped_column(String(12))
    transaction_count: Mapped[int] = mapped_column(Integer, default=0)
    total_amount_inr: Mapped[Decimal] = mapped_column(Numeric(18, 2))
    avg_amount_inr: Mapped[Decimal | None] = mapped_column(Numeric(18, 2), nullable=True)
    unique_customers: Mapped[int] = mapped_column(Integer, default=0)
    data_classification: Mapped[str] = mapped_column(String(40), default="user_uploaded_unverified")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class FounderDataEntity(Base):
    __tablename__ = "founder_data_entities"
    __table_args__ = (
        Index("ix_founder_data_entities_founder_type", "founder_id", "entity_type"),
        Index("ix_founder_data_entities_job_id", "ingestion_job_id"),
        Index("ix_founder_data_entities_period", "founder_id", "period_month"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    ingestion_job_id: Mapped[str] = mapped_column(ForeignKey("data_ingestion_jobs.id", ondelete="CASCADE"))
    entity_type: Mapped[str] = mapped_column(String(48))
    destination_module: Mapped[str] = mapped_column(String(80))
    source_row_number: Mapped[int] = mapped_column(Integer, default=0)
    record_date: Mapped[str | None] = mapped_column(String(32), nullable=True)
    period_month: Mapped[str | None] = mapped_column(String(7), nullable=True)
    record_key: Mapped[str | None] = mapped_column(String(160), nullable=True)
    amount_inr: Mapped[Decimal | None] = mapped_column(Numeric(18, 2), nullable=True)
    original_currency: Mapped[str | None] = mapped_column(String(12), nullable=True)
    normalized_data: Mapped[dict] = mapped_column(JSONType, default=dict)
    original_data: Mapped[dict] = mapped_column(JSONType, default=dict)
    data_classification: Mapped[str] = mapped_column(String(40), default="user_uploaded_unverified")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class InvestorInterest(Base):
    __tablename__ = "investor_interests"
    __table_args__ = (
        UniqueConstraint("investor_id", "startup_id", name="uq_investor_interest_pair"),
        Index("ix_investor_interests_startup_id", "startup_id"),
        Index("ix_investor_interests_investor_id", "investor_id"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    investor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    startup_id: Mapped[str] = mapped_column(ForeignKey("startups.id", ondelete="CASCADE"))
    status: Mapped[str] = mapped_column(String(32), default="interested")
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    shared_profile: Mapped[dict] = mapped_column(JSONType, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Conversation(Base):
    __tablename__ = "conversations"
    __table_args__ = (
        UniqueConstraint("founder_id", "investor_id", name="uq_conversation_pair"),
        Index("ix_conversations_founder_id", "founder_id"),
        Index("ix_conversations_investor_id", "investor_id"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    investor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    startup_id: Mapped[str] = mapped_column(ForeignKey("startups.id", ondelete="CASCADE"))
    interest_id: Mapped[str | None] = mapped_column(ForeignKey("investor_interests.id", ondelete="SET NULL"), nullable=True)
    is_blocked: Mapped[bool] = mapped_column(Boolean, default=False)
    blocked_by: Mapped[str | None] = mapped_column(String(36), nullable=True)
    is_reported: Mapped[bool] = mapped_column(Boolean, default=False)
    report_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (
        Index("ix_messages_conversation_created", "conversation_id", "created_at"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    conversation_id: Mapped[str] = mapped_column(ForeignKey("conversations.id", ondelete="CASCADE"))
    sender_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class LegalDocument(Base):
    __tablename__ = "legal_documents"
    __table_args__ = (
        Index("ix_legal_documents_founder_id", "founder_id"),
        Index("ix_legal_documents_category", "founder_id", "category"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    startup_id: Mapped[str | None] = mapped_column(ForeignKey("startups.id", ondelete="SET NULL"), nullable=True)
    category: Mapped[str] = mapped_column(String(48))
    title: Mapped[str] = mapped_column(String(160))
    filename: Mapped[str] = mapped_column(String(255))
    storage_key: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(120))
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    sha256_hash: Mapped[str] = mapped_column(String(64))
    verification_status: Mapped[str] = mapped_column(String(24), default="self_reported")
    visibility: Mapped[str] = mapped_column(String(24), default="private")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class LegalDocumentShare(Base):
    __tablename__ = "legal_document_shares"
    __table_args__ = (
        UniqueConstraint("document_id", "investor_id", name="uq_legal_doc_share_pair"),
        Index("ix_legal_doc_shares_investor_id", "investor_id"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    document_id: Mapped[str] = mapped_column(ForeignKey("legal_documents.id", ondelete="CASCADE"))
    founder_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    investor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class LegalDocumentAuditLog(Base):
    __tablename__ = "legal_document_audit_logs"
    __table_args__ = (
        Index("ix_legal_doc_audit_doc_created", "document_id", "created_at"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    document_id: Mapped[str | None] = mapped_column(ForeignKey("legal_documents.id", ondelete="SET NULL"), nullable=True)
    actor_user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action: Mapped[str] = mapped_column(String(32))
    target_user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    detail: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
