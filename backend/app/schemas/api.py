from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


class RegisterRequest(BaseModel):
    display_name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    role: Literal["founder", "investor"]
    consents: list["ConsentInput"] = Field(min_length=1)

    @field_validator("display_name")
    @classmethod
    def strip_display_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Full name is required")
        return cleaned

    @model_validator(mode="after")
    def account_storage_consent(self):
        if not any(item.purpose == "account_storage" and item.granted for item in self.consents):
            raise ValueError("account_storage consent is required to create an account")
        purposes = [item.purpose for item in self.consents]
        if len(purposes) != len(set(purposes)):
            raise ValueError("Each consent purpose must be submitted once")
        allowed = {"account_storage", "product_updates", "investor_matching", "investor_discovery", "investor_profile_sharing", "company_data_storage"}
        if any(item.purpose not in allowed for item in self.consents):
            raise ValueError("Unsupported consent purpose")
        if self.role == "investor" and not {"investor_matching", "investor_discovery", "company_data_storage"}.issubset(set(purposes)):
            raise ValueError("Investor matching, discovery and company data permissions must each be explicitly recorded")
        return self


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str


class FounderProfileInput(BaseModel):
    display_name: str = Field(min_length=1, max_length=120)
    contact_data: dict[str, Any] = Field(default_factory=dict)

    @field_validator("display_name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Display name is required")
        return cleaned


class FounderExperienceInput(BaseModel):
    organization: str = Field(min_length=1, max_length=160)
    designation: str = Field(min_length=1, max_length=120)
    start_date: date
    end_date: date | None = None
    current_position: bool = False
    description: str = Field(default="", max_length=2000)

    @field_validator("organization", "designation", "description")
    @classmethod
    def strip_experience_text(cls, value: str) -> str:
        return value.strip()

    @model_validator(mode="after")
    def valid_experience_period(self):
        if self.current_position and self.end_date is not None:
            raise ValueError("Current positions cannot have an end date")
        if self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("Experience end date cannot precede its start date")
        return self


class FounderEducationInput(BaseModel):
    institution: str = Field(min_length=1, max_length=200)
    qualification: str = Field(min_length=1, max_length=160)
    field_of_study: str = Field(default="", max_length=160)
    start_year: int | None = Field(default=None, ge=1900, le=2100)
    end_year: int | None = Field(default=None, ge=1900, le=2100)
    description: str = Field(default="", max_length=2000)

    @field_validator("institution", "qualification", "field_of_study", "description")
    @classmethod
    def strip_education_text(cls, value: str) -> str:
        return value.strip()

    @model_validator(mode="after")
    def valid_education_period(self):
        if self.start_year is not None and self.end_year is not None and self.end_year < self.start_year:
            raise ValueError("Education end year cannot precede its start year")
        return self


class FounderCertificationInput(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    issuer: str = Field(min_length=1, max_length=200)
    issued_on: date | None = None
    expires_on: date | None = None
    credential_id: str = Field(default="", max_length=120)
    credential_url: str = Field(default="", max_length=500)

    @field_validator("name", "issuer", "credential_id", "credential_url")
    @classmethod
    def strip_certification_text(cls, value: str) -> str:
        return value.strip()

    @model_validator(mode="after")
    def valid_certification_period(self):
        if self.issued_on and self.expires_on and self.expires_on < self.issued_on:
            raise ValueError("Certification expiry cannot precede its issue date")
        if self.credential_url and not self.credential_url.startswith(("https://", "http://")):
            raise ValueError("Credential URL must use HTTP or HTTPS")
        return self


class FounderTeamMemberInput(BaseModel):
    id: str | None = Field(default=None, min_length=1, max_length=36)
    name: str = Field(min_length=1, max_length=160)
    designation: str = Field(min_length=1, max_length=120)
    role: str = Field(default="", max_length=80)
    biography: str = Field(default="", max_length=1200)
    experience: str = Field(default="", max_length=1200)
    linkedin_url: str = Field(default="", max_length=500)
    display_order: int = Field(default=0, ge=0, le=10000)

    @field_validator("name", "designation", "role", "biography", "experience", "linkedin_url")
    @classmethod
    def strip_team_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("linkedin_url")
    @classmethod
    def validate_linkedin_url(cls, value: str) -> str:
        if value and not value.startswith(("https://", "http://")):
            raise ValueError("LinkedIn URL must use HTTP or HTTPS")
        return value


class InvestorProfileInput(BaseModel):
    display_name: str = Field(min_length=1, max_length=120)
    contact_data: dict[str, Any] = Field(default_factory=dict)

    @field_validator("display_name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Display name is required")
        return cleaned


class InvestorDiligenceNoteCreate(BaseModel):
    startup_id: str = Field(min_length=1, max_length=36)
    content: str = Field(min_length=1, max_length=5000)

    @field_validator("content")
    @classmethod
    def clean_content(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Diligence note cannot be empty")
        return cleaned


class InvestorDiligenceNoteUpdate(BaseModel):
    content: str = Field(min_length=1, max_length=5000)

    @field_validator("content")
    @classmethod
    def clean_content(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Diligence note cannot be empty")
        return cleaned


class ChangePasswordInput(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=12, max_length=128)


class EmailVerificationInput(BaseModel):
    token: str = Field(min_length=32, max_length=256)


class EmailAddressInput(BaseModel):
    email: EmailStr


class InvestorAccountPreferenceInput(BaseModel):
    theme: Literal["Light", "Dark", "System"] = "Light"
    language: Literal["English", "English (India)"] = "English"
    currency: Literal["INR", "USD"] = "INR"


class NotificationPreferenceInput(BaseModel):
    in_app_enabled: bool
    email_enabled: bool


class FounderDocumentShareInput(BaseModel):
    investor_id: str = Field(min_length=1, max_length=36)


class SupportTicketInput(BaseModel):
    category: Literal["uploads", "dashboard", "fundability", "ai_agent", "account", "other"]
    subject: str = Field(min_length=4, max_length=160)
    description: str = Field(min_length=10, max_length=4000)
    context_page: str = Field(default="", max_length=120)

    @field_validator("subject", "description", "context_page")
    @classmethod
    def strip_text(cls, value: str) -> str:
        return value.strip()

    @model_validator(mode="after")
    def non_empty_fields(self):
        if len(self.subject) < 4:
            raise ValueError("Subject must be at least 4 characters")
        if len(self.description) < 10:
            raise ValueError("Description must be at least 10 characters")
        return self


class SupportTicketReplyInput(BaseModel):
    body: str = Field(min_length=1, max_length=4000)

    @field_validator("body")
    @classmethod
    def strip_body(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Reply cannot be blank")
        return cleaned


class SupportTicketStatusInput(BaseModel):
    status: Literal["open", "in_progress", "waiting_on_customer", "resolved", "closed"]


class StartupInput(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    stage: str = Field(min_length=1, max_length=40)
    subsector: str = Field(min_length=1, max_length=80)
    geography: str = Field(default="India", max_length=80)
    raise_amount: Decimal | None = Field(default=None, gt=0, max_digits=20, decimal_places=2)
    raise_amount_unit: Literal["INR", "INR_THOUSAND", "INR_LAKH", "INR_CRORE"] = "INR_CRORE"
    thesis: str = Field(default="", max_length=4000)
    profile_visibility: Literal["private", "public"] = "private"
    evidence: dict[str, dict[str, Any] | list[FounderTeamMemberInput] | None] = Field(default_factory=dict)

    @field_validator("evidence")
    @classmethod
    def validate_evidence_records(cls, value):
        if "team_members" not in value:
            return value
        team = value["team_members"]
        if not isinstance(team, list) or len(team) > 100:
            raise ValueError("evidence.team_members must be a list of at most 100 records")
        return {
            **value,
            "team_members": [
                member if isinstance(member, FounderTeamMemberInput)
                else FounderTeamMemberInput.model_validate(member)
                for member in team
            ],
        }

    @field_validator("name", "stage", "subsector", "geography")
    @classmethod
    def normalize_startup_fields(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Startup name, stage, sector and geography cannot be blank")
        return cleaned


class InvestorPreferenceInput(BaseModel):
    stages: list[str] = Field(default_factory=list, max_length=20)
    subsectors: list[str] = Field(default_factory=list, max_length=50)
    geographies: list[str] = Field(default_factory=list, max_length=50)
    ticket_min: Decimal | None = Field(default=None, ge=0, max_digits=20, decimal_places=2)
    ticket_max: Decimal | None = Field(default=None, gt=0, max_digits=20, decimal_places=2)
    ticket_unit: Literal["INR", "INR_THOUSAND", "INR_LAKH", "INR_CRORE"] = "INR"
    thesis_terms: list[str] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def ticket_range_ordered(self):
        if self.ticket_min is not None and self.ticket_max is not None and self.ticket_min > self.ticket_max:
            raise ValueError("ticket_min must not exceed ticket_max")
        return self


class InvestorTransactionInput(BaseModel):
    startup_id: str = Field(min_length=1, max_length=36)
    transaction_type: Literal["investment", "follow_on", "realization"]
    amount: Decimal = Field(gt=0, allow_inf_nan=False, max_digits=20, decimal_places=2)
    cost_basis: Decimal | None = Field(default=None, gt=0, allow_inf_nan=False, max_digits=20, decimal_places=2)
    transacted_at: datetime
    source_note: str = Field(default="", max_length=1000)

    @model_validator(mode="after")
    def validate_realization(self):
        if self.transaction_type == "realization" and self.cost_basis is None:
            raise ValueError("Realization transactions require the disposed investment cost basis")
        if self.transaction_type != "realization" and self.cost_basis is not None:
            raise ValueError("Cost basis is only accepted for realization transactions")
        return self


class InvestorValuationInput(BaseModel):
    startup_id: str = Field(min_length=1, max_length=36)
    value: Decimal = Field(ge=0, allow_inf_nan=False, max_digits=20, decimal_places=2)
    valued_at: datetime
    source_note: str = Field(default="", max_length=1000)


class InvestorPipelineInput(BaseModel):
    startup_id: str = Field(min_length=1, max_length=36)
    stage: Literal["sourced", "under_review", "due_diligence", "term_sheet", "invested", "passed"]
    note: str = Field(default="", max_length=1000)


class ConsentInput(BaseModel):
    purpose: str = Field(min_length=2, max_length=80, pattern=r"^[a-z0-9_.-]+$")
    granted: bool = True


class AssistantQuestion(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    conversation_id: str | None = Field(default=None, max_length=64)
    agent_type: str | None = Field(default=None, max_length=48)


class FounderAgentRunRequest(BaseModel):
    deck_id: str | None = Field(default=None, max_length=36)
    focus: str | None = Field(default=None, max_length=400)
    use_ai: bool = True
    trigger_prediction: bool = False


class ReadinessResponse(BaseModel):
    model_config = ConfigDict(extra="allow")
    output_type: Literal["evidence_readiness"]
    completeness: float
    missing_evidence: list[str]
    unverified_evidence: list[str]
    is_prediction: Literal[False]
    funding_probability_influenced: Literal[False]


class FundingEventInput(BaseModel):
    amount: float = Field(gt=0)
    currency: Literal["INR", "USD"] = "INR"
    instrument: str = Field(min_length=1, max_length=60)
    announced_at: datetime
    source: str = Field(default="founder_reported", max_length=200)
