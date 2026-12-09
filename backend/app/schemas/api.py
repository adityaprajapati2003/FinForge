from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    role: Literal["founder", "investor"]
    consents: list["ConsentInput"] = Field(min_length=1)

    @model_validator(mode="after")
    def account_storage_consent(self):
        if not any(item.purpose == "account_storage" and item.granted for item in self.consents):
            raise ValueError("account_storage consent is required to create an account")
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
    raise_amount: float | None = Field(default=None, gt=0)
    thesis: str = Field(default="", max_length=4000)
    profile_visibility: Literal["private", "public"] = "private"
    evidence: dict[str, dict[str, Any] | None] = Field(default_factory=dict)


class InvestorPreferenceInput(BaseModel):
    stages: list[str] = Field(default_factory=list, max_length=20)
    subsectors: list[str] = Field(default_factory=list, max_length=50)
    geographies: list[str] = Field(default_factory=list, max_length=50)
    ticket_min: float | None = Field(default=None, ge=0)
    ticket_max: float | None = Field(default=None, gt=0)
    thesis_terms: list[str] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def ticket_range_ordered(self):
        if self.ticket_min is not None and self.ticket_max is not None and self.ticket_min > self.ticket_max:
            raise ValueError("ticket_min must not exceed ticket_max")
        return self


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
