from datetime import datetime, timezone

from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.db.database import get_session_factory
from app.models import FounderProfile, User


def _auth_header(api, email: str, password: str) -> dict[str, str]:
    token = api.post("/api/v1/auth/token", json={"email": email, "password": password}).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _register_and_login(api, email: str, role: str, display_name: str, consents: list[dict] | None = None) -> dict[str, str]:
    merged = {"account_storage": True}
    if role == "investor":
        merged.update({
            "investor_matching": True,
            "investor_discovery": True,
            "investor_profile_sharing": False,
            "company_data_storage": False,
        })
    for item in consents or []:
        merged[item["purpose"]] = item["granted"]
    payload = {
        "email": email,
        "password": "StrongPassword!123",
        "role": role,
        "display_name": display_name,
        "consents": [{"purpose": k, "granted": v} for k, v in merged.items()],
    }
    res = api.post("/api/v1/auth/register", json=payload)
    assert res.status_code == 201, res.text
    return _auth_header(api, email, "StrongPassword!123")


def test_founder_profile_rejects_photo_key_mass_assignment_and_traversal(client):
    rate_limiter.reset()
    api, factory = client
    headers = _register_and_login(api, "founder-sec@example.com", "founder", "Founder Sec")

    res = api.put(
        "/api/v1/founders/me/profile",
        headers=headers,
        json={
            "display_name": "Founder Sec",
            "contact_data": {"profile_photo_storage_key": "../../.env"},
        },
    )
    assert res.status_code == 422

    bad_field = api.put(
        "/api/v1/founders/me/profile",
        headers=headers,
        json={
            "display_name": "Founder Sec",
            "contact_data": {"arbitrary_internal_flag": True},
        },
    )
    assert bad_field.status_code == 422

    # Even if a traversal key existed in DB, download must refuse it with 404.
    with factory() as db:
        user = db.query(User).filter(User.email == "founder-sec@example.com").one()
        profile = db.get(FounderProfile, user.id)
        profile.contact_data = {"profile_photo_storage_key": "../secret.txt"}
        db.commit()

    photo = api.get("/api/v1/founders/me/profile-photo", headers=headers)
    assert photo.status_code == 404


def test_password_change_invalidates_existing_tokens(client):
    rate_limiter.reset()
    api, _ = client
    old_headers = _register_and_login(api, "pw-rotate@example.com", "founder", "PW User")
    assert api.get("/api/v1/auth/me", headers=old_headers).status_code == 200

    changed = api.put(
        "/api/v1/auth/password",
        headers=old_headers,
        json={"current_password": "StrongPassword!123", "new_password": "NewStrongPassword!456"},
    )
    assert changed.status_code == 200

    # Old token must be rejected immediately.
    assert api.get("/api/v1/auth/me", headers=old_headers).status_code == 401

    new_headers = _auth_header(api, "pw-rotate@example.com", "NewStrongPassword!456")
    assert api.get("/api/v1/auth/me", headers=new_headers).status_code == 200


def test_login_rate_limiting_returns_429(client):
    rate_limiter.reset()
    api, _ = client
    _register_and_login(api, "ratelimit@example.com", "investor", "Rate Limit")
    for _ in range(19):
        resp = api.post(
            "/api/v1/auth/token",
            json={"email": "ratelimit@example.com", "password": "WrongPassword!123"},
        )
        assert resp.status_code == 401
    blocked = api.post(
        "/api/v1/auth/token",
        json={"email": "ratelimit@example.com", "password": "WrongPassword!123"},
    )
    assert blocked.status_code == 429
    rate_limiter.reset()


def test_upload_investor_company_details_enforces_413_size_limit(client, monkeypatch):
    rate_limiter.reset()
    api, _ = client
    headers = _register_and_login(
        api,
        "inv-upload@example.com",
        "investor",
        "Investor Upload",
        consents=[{"purpose": "company_data_storage", "granted": True}],
    )
    monkeypatch.setattr(settings, "max_upload_bytes", 64)
    oversized_pdf = b"%PDF-1.4\n" + (b"0" * 128)
    res = api.post(
        "/api/v1/investors/me/company-details",
        headers=headers,
        data={"company_name": "Acme FinTech"},
        files={"file": ("details.pdf", oversized_pdf, "application/pdf")},
    )
    assert res.status_code == 413

    valid_pdf = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"
    ok = api.post(
        "/api/v1/investors/me/company-details",
        headers=headers,
        data={"company_name": "Acme FinTech"},
        files={"file": ("details.pdf", valid_pdf, "application/pdf")},
    )
    assert ok.status_code == 201


def test_privacy_export_includes_all_investor_tables_and_erase_deletes_user(client):
    rate_limiter.reset()
    api, _ = client
    founder_headers = _register_and_login(api, "f-exp@example.com", "founder", "Founder Export")
    startup = api.post(
        "/api/v1/startups",
        headers=founder_headers,
        json={
            "name": "ExportPay",
            "stage": "Seed",
            "subsector": "Payments",
            "geography": "Bengaluru",
            "raise_amount": 5,
            "raise_amount_unit": "INR_CRORE",
            "thesis": "UPI infrastructure",
            "profile_visibility": "public",
            "evidence": {},
        },
    )
    assert startup.status_code == 201
    startup_id = startup.json()["startup_id"]

    inv_headers = _register_and_login(
        api,
        "i-exp@example.com",
        "investor",
        "Investor Export",
        consents=[
            {"purpose": "account_storage", "granted": True},
            {"purpose": "investor_discovery", "granted": True},
            {"purpose": "investor_matching", "granted": True},
        ],
    )
    assert api.put(
        "/api/v1/investors/me/account-preferences",
        headers=inv_headers,
        json={"theme": "Dark", "language": "English", "currency": "INR"},
    ).status_code == 200
    assert api.put(
        f"/api/v1/investors/me/watchlist/{startup_id}",
        headers=inv_headers,
    ).status_code in (200, 201)
    assert api.put(
        "/api/v1/investors/me/pipeline",
        headers=inv_headers,
        json={"startup_id": startup_id, "stage": "due_diligence", "note": "Reviewing"},
    ).status_code in (200, 201)
    assert api.post(
        "/api/v1/investors/me/portfolio/transactions",
        headers=inv_headers,
        json={
            "startup_id": startup_id,
            "amount": 1000000,
            "currency": "INR",
            "transaction_type": "investment",
            "transacted_at": datetime(2026, 1, 15, tzinfo=timezone.utc).isoformat(),
            "source_note": "Seed round",
        },
    ).status_code == 201
    assert api.post(
        "/api/v1/investors/me/portfolio/valuations",
        headers=inv_headers,
        json={
            "startup_id": startup_id,
            "value": 1200000,
            "currency": "INR",
            "valued_at": datetime(2026, 6, 15, tzinfo=timezone.utc).isoformat(),
            "source_note": "Latest round",
        },
    ).status_code == 201

    exported = api.get("/api/v1/privacy/export", headers=inv_headers)
    assert exported.status_code == 200
    body = exported.json()
    assert body["investor_account_preferences"]["theme"] == "Dark"
    assert len(body["investor_transactions"]) == 1
    assert len(body["investor_valuations"]) == 1
    assert len(body["investor_pipeline_deals"]) == 1
    assert len(body["investor_watchlist"]) == 1
    assert len(body["investor_activity"]) >= 1
    assert "founder_saved_investors" in body

    erased = api.delete("/api/v1/privacy/account", headers=inv_headers)
    assert erased.status_code == 204
    assert api.get("/api/v1/auth/me", headers=inv_headers).status_code == 401


def test_get_session_factory_reuses_engine(monkeypatch):
    monkeypatch.setattr(settings, "database_url", "sqlite:///:memory:")
    f1 = get_session_factory()
    f2 = get_session_factory()
    assert f1 is f2
    assert f1.kw["bind"] is f2.kw["bind"]
