"""Batch 6 tests for INR compact formatting, FX non-silent conversion, AI status health_ok, and /health/details."""

from __future__ import annotations

from decimal import Decimal

import pytest

from app.services.fx import (
    convert_to_inr,
    format_inr_compact,
    format_ticket_range_inr,
    get_inr_fx_rates,
    normalize_raw_ticket_range,
)
from tests.test_api import grant, register, startup_payload


def test_inr_compact_and_ticket_range_formatting():
    assert format_inr_compact(Decimal("5000000")) == "₹50 lakh"
    assert format_inr_compact(Decimal("100000000")) == "₹10 crore"
    assert format_inr_compact(Decimal("15000000")) == "₹1.5 crore"
    assert format_inr_compact(Decimal("25000")) == "₹25,000"
    assert format_ticket_range_inr(5000000, 100000000) == "₹50 lakh – ₹10 crore"
    assert normalize_raw_ticket_range("5000000.00 - 100000000.00 INR") == "₹50 lakh – ₹10 crore"


def test_fx_conversion_never_silently_treats_foreign_currency_as_inr(monkeypatch):
    inr_val, meta = convert_to_inr(Decimal("1250.50"), "INR")
    assert inr_val == Decimal("1250.50")
    assert meta is None

    # Available rate: 1 INR = 0.012 USD -> 120 USD = 10,000 INR
    fake_fx = {
        "available": True,
        "base": "INR",
        "rates": {"USD": 0.012},
        "date": "2026-12-20",
        "source": "Frankfurter",
    }
    conv, conv_meta = convert_to_inr(Decimal("120"), "USD", rates_payload=fake_fx)
    assert conv == Decimal("10000.00")
    assert conv_meta["fx_rate_inr_to_currency"] == 0.012

    # Unavailable FX must raise instead of returning 120 as INR!
    with pytest.raises(ValueError, match="Cannot normalize currency 'USD'"):
        convert_to_inr(Decimal("120"), "USD", rates_payload={"available": False, "rates": {}})

    # Scrubbed error message in get_inr_fx_rates
    from app.services import fx as fx_mod
    fx_mod._FX_CACHE["expires_at"] = 0.0
    fx_mod._FX_CACHE["payload"] = None

    def boom(*_a, **_kw):
        raise RuntimeError("SECRET_PROXY_TOKEN_999")

    import httpx
    monkeypatch.setattr(httpx.Client, "get", boom)
    res = get_inr_fx_rates(force_refresh=True)
    assert res["available"] is False
    assert "SECRET_PROXY_TOKEN_999" not in str(res)
    assert "RuntimeError" in res["message"]


def test_ai_status_includes_health_ok_and_health_details_endpoint(client, monkeypatch):
    api, _ = client
    fh, _ = register(api, "b6-f@example.com", "founder")
    ih, _ = register(api, "b6-i@example.com", "investor")
    grant(api, fh, "profile_storage")
    grant(api, fh, "profile_discovery")

    # Unconfigured AI status includes health_ok=False & fallback="deterministic"
    from app.core.config import settings
    monkeypatch.setattr(settings, "ai_provider", "")
    st = api.get("/api/v1/ai/status", headers=fh)
    assert st.status_code == 200
    assert st.json()["health_ok"] is False
    assert st.json()["fallback"] == "deterministic"

    # Configured without active probe includes health_ok=None & fallback="deterministic"
    monkeypatch.setattr(settings, "ai_provider", "gemini")
    monkeypatch.setattr(settings, "gemini_api_key", "NEVER_LEAK_B6_SECRET")
    monkeypatch.setattr(settings, "gemini_model", "gemini-1.5-flash")
    st2 = api.get("/api/v1/ai/status", headers=fh)
    assert st2.status_code == 200
    assert "health_ok" in st2.json()
    assert st2.json()["fallback"] == "deterministic"
    assert "NEVER_LEAK_B6_SECRET" not in st2.text

    # /api/v1/health/details returns non-secret dependency checks and keeps outputs separated
    hd = api.get("/api/v1/health/details", headers=fh)
    assert hd.status_code == 200
    body = hd.json()
    assert body["dependencies"]["postgres"]["ok"] is True
    assert body["ml_model"]["outputs_separated"] is True
    assert "NEVER_LEAK_B6_SECRET" not in hd.text

    # Interest ticket_range formatted in Indian notation
    s = api.post("/api/v1/startups", headers=fh, json=startup_payload())
    assert s.status_code == 201
    pref = api.put(
        "/api/v1/investors/me/preferences",
        headers=ih,
        json={"stages": ["seed"], "subsectors": ["payments"], "geographies": ["India"], "ticket_min": 5000000, "ticket_max": 100000000},
    )
    assert pref.status_code == 200
    ir = api.post("/api/v1/interests", headers=ih, json={"startup_id": s.json()["startup_id"], "status": "interested"})
    assert ir.status_code == 201
    assert ir.json()["shared_profile"]["ticket_range"] == "₹50 lakh – ₹10 crore"
