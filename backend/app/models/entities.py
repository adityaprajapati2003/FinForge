from datetime import datetime, timezone
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, Numeric, String, Text, UniqueConstraint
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
    question: Mapped[str] = mapped_column(Text)
    answer: Mapped[str] = mapped_column(Text)
    citations: Mapped[list] = mapped_column(JSONType, default=list)
    grounding_status: Mapped[str] = mapped_column(String(64))
    provider: Mapped[str | None] = mapped_column(String(80), nullable=True)
    model: Mapped[str | None] = mapped_column(String(120), nullable=True)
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
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(160))
    body: Mapped[str] = mapped_column(Text, default="")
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
