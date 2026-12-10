from datetime import datetime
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


class StartupInput(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    stage: str = Field(min_length=1, max_length=40)
    subsector: str = Field(min_length=1, max_length=80)
    geography: str = Field(default="India", max_length=80)
    raise_amount: Decimal | None = Field(default=None, gt=0, max_digits=20, decimal_places=2)
    raise_amount_unit: Literal["INR", "INR_THOUSAND", "INR_LAKH", "INR_CRORE"] = "INR_CRORE"
    thesis: str = Field(default="", max_length=4000)
    profile_visibility: Literal["private", "public"] = "private"
    evidence: dict[str, dict[str, Any] | None] = Field(default_factory=dict)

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


class ReadinessResponse(BaseModel):
    model_config = ConfigDict(extra="allow")
    output_type: Literal["evidence_readiness"]
    completeness: float
    missing_evidence: list[str]
    unverified_evidence: list[str]
    is_prediction: Literal[False]
    funding_probability_influenced: Literal[False]
