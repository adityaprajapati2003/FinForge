"""Tests for Phase 3 server-built features, provenance cutoffs, and evidence verification hardening."""

from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal

import pytest
from app.models import FundingEvent, Startup
from app.services.feature_builder import (
    build_model_features,
    get_model_feature_schema,
    sanitize_client_evidence,
)
from ml.src.features.provenance import validate_feature_provenance
from tests.test_api import grant, register, startup_payload


def test_founder_cannot_self_verify_evidence_via_put_startups_me(client):
    api, factory = client
    headers, _uid = register(api, "selfverify@example.com", "founder")
    grant(api, headers, "profile_storage")

    create = api.post("/api/v1/startups", headers=headers, json=startup_payload())
    assert create.status_code == 201, create.text
    sid = create.json()["startup_id"]

    attempt = api.put(
        "/api/v1/startups/me",
        headers=headers,
        json={
            **startup_payload(),
            "evidence": {
                "revenue_evidence": {
                    "present": True,
                    "source": "fake_pdf",
                    "verification_status": "verified",
                    "verified": True,
                },
                "model_features": {"evil": {"value": 999}},
            },
        },
    )
    assert attempt.status_code == 200, attempt.text
    with factory() as db:
        ev = db.get(Startup, sid).evidence
    assert ev["revenue_evidence"]["verification_status"] == "self_reported"
    assert "verified" not in ev["revenue_evidence"]
    assert "model_features" not in ev


def test_post_cutoff_feature_is_rejected():
    bad_feature = {
        "name": "last_round_amount_inr",
        "value": 1000000.0,
        "unit": "INR",
        "period": "2025-01",
        "source": "funding_events",
        "collected_date": "2025-06-15",
        "verification_status": "self_reported",
        "prediction_cutoff": "2025-06-01",
    }
    with pytest.raises(ValueError, match="after prediction cutoff"):
        validate_feature_provenance([bad_feature])


def test_build_model_features_and_schema(client):
    api, factory = client
    headers, uid = register(api, "featbuild@example.com", "founder")
    grant(api, headers, "profile_storage")
    grant(api, headers, "model_scoring")
    create = api.post("/api/v1/startups", headers=headers, json=startup_payload())
    assert create.status_code == 201
    sid = create.json()["startup_id"]

    # Insert one past and one future FundingEvent
    with factory() as db:
        db.add(FundingEvent(
            startup_id=sid,
            instrument="priced_equity",
            announced_at=datetime(2024, 5, 1, tzinfo=timezone.utc),
            amount=20000000.0,
            currency="INR",
            source="founder_reported",
        ))
        db.add(FundingEvent(
            startup_id=sid,
            instrument="priced_equity",
            announced_at=datetime(2026, 12, 1, tzinfo=timezone.utc),
            amount=99000000.0,
            currency="INR",
            source="future_event",
        ))
        db.commit()
        startup = db.get(Startup, sid)
        feats = build_model_features(db, startup, prediction_cutoff=date(2025, 6, 1))
        assert feats["past_rounds_count"]["value"] == 1.0  # future event excluded!
        assert feats["last_round_amount_inr"]["value"] == 20000000.0
        assert feats["past_rounds_count"]["verification_status"] == "self_reported"

    schema_res = api.get("/api/v1/scores/feature-schema", headers=headers)
    assert schema_res.status_code == 200
    assert "available" in schema_res.json()
