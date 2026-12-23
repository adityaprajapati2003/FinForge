from datetime import datetime, timezone

from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.workers.tasks import send_notification_email


def _register_and_login(api, email: str, role: str, display_name: str) -> dict[str, str]:
    consents = [{"purpose": "account_storage", "granted": True}]
    if role == "investor":
        consents.extend([
            {"purpose": "investor_matching", "granted": True},
            {"purpose": "investor_discovery", "granted": True},
            {"purpose": "investor_profile_sharing", "granted": False},
            {"purpose": "company_data_storage", "granted": False},
        ])
    reg = api.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword!123",
            "role": role,
            "display_name": display_name,
            "consents": consents,
        },
    )
    assert reg.status_code == 201
    token = api.post(
        "/api/v1/auth/token",
        json={"email": email, "password": "StrongPassword!123"},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_funding_events_crud_and_ownership(client):
    rate_limiter.reset()
    api, _ = client
    f1 = _register_and_login(api, "fe1@example.com", "founder", "Founder One")
    f2 = _register_and_login(api, "fe2@example.com", "founder", "Founder Two")

    assert api.get("/api/v1/founders/me/funding-events", headers=f1).json() == []
    assert api.post(
        "/api/v1/founders/me/funding-events",
        headers=f1,
        json={
            "amount": 2500000,
            "currency": "INR",
            "instrument": "SAFE",
            "announced_at": datetime(2026, 2, 1, tzinfo=timezone.utc).isoformat(),
            "source": "founder_reported",
        },
    ).status_code == 409

    assert api.post(
        "/api/v1/startups",
        headers=f1,
        json={
            "name": "EventPay",
            "stage": "pre_seed",
            "subsector": "Payments",
            "geography": "Mumbai",
            "raise_amount": 2.5,
            "raise_amount_unit": "INR_CRORE",
            "thesis": "B2B payments",
            "profile_visibility": "private",
            "evidence": {},
        },
    ).status_code == 201

    created = api.post(
        "/api/v1/founders/me/funding-events",
        headers=f1,
        json={
            "amount": 2500000,
            "currency": "INR",
            "instrument": "SAFE",
            "announced_at": datetime(2026, 2, 1, tzinfo=timezone.utc).isoformat(),
            "source": "founder_reported",
        },
    )
    assert created.status_code == 201
    event_id = created.json()["id"]
    assert len(api.get("/api/v1/founders/me/funding-events", headers=f1).json()) == 1

    # Founder 2 cannot delete Founder 1's funding event.
    assert api.delete(f"/api/v1/founders/me/funding-events/{event_id}", headers=f2).status_code == 404
    assert api.delete(f"/api/v1/founders/me/funding-events/{event_id}", headers=f1).status_code == 204
    assert api.get("/api/v1/founders/me/funding-events", headers=f1).json() == []


def test_send_notification_email_skips_when_unconfigured(monkeypatch):
    monkeypatch.setattr(settings, "smtp_host", "")
    monkeypatch.setattr(settings, "smtp_sender_email", "")
    result = send_notification_email("user-1", "support", "Subject", "Body")
    assert result == {"status": "skipped", "reason": "SMTP_UNCONFIGURED"}
