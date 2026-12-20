"""Comprehensive end-to-end tests for Phase 5: founder-investor link & consent-gated messaging."""

from __future__ import annotations

from app.api.v1.messaging_router import notify_matching_investors_sync
from app.models import Notification
from sqlalchemy import select
from tests.test_api import grant, register, startup_payload


def _create_listed_startup(api, email: str):
    fh, fuid = register(api, email, "founder")
    grant(api, fh, "profile_storage")
    grant(api, fh, "profile_discovery")
    s_res = api.post("/api/v1/startups", headers=fh, json={
        **startup_payload(),
        "name": "FinLink Demo",
        "subsector": "payments",
        "stage": "seed",
        "geography": "India",
        "raise_amount": 5.0,
        "profile_visibility": "public",
    })
    assert s_res.status_code == 201, s_res.text
    return fh, fuid, s_res.json()["startup_id"]


def test_phase5_full_link_consent_dedupe_and_messaging_flow(client):
    api, factory = client
    fh, fuid, sid = _create_listed_startup(api, "p5-founder@example.com")

    # 1. Investor A: compatible AND opted-in to investor_discovery + investor_matching
    ih_a, iuid_a = register(api, "p5-inva@example.com", "investor")
    grant(api, ih_a, "investor_discovery")
    grant(api, ih_a, "investor_matching")
    assert api.put("/api/v1/investors/me/preferences", headers=ih_a, json={
        "stages": ["SEED"],  # uppercase to verify case-insensitive match!
        "subsectors": ["Payments"],
        "geographies": ["india"],
        "min_ticket": 1000000,
        "max_ticket": 100000000,
    }).status_code == 200

    # 2. Investor B: compatible preferences, REVOKED investor_discovery consent
    ih_b, iuid_b = register(api, "p5-invb@example.com", "investor")
    assert api.post("/api/v1/consents", headers=ih_b, json={"purpose": "investor_discovery", "granted": False}).status_code in (200, 201)
    assert api.put("/api/v1/investors/me/preferences", headers=ih_b, json={
        "stages": ["seed"], "subsectors": ["payments"], "geographies": ["India"],
    }).status_code == 200

    # 3. Investor C: opted-in, INCOMPATIBLE sector
    ih_c, iuid_c = register(api, "p5-invc@example.com", "investor")
    grant(api, ih_c, "investor_discovery")
    assert api.put("/api/v1/investors/me/preferences", headers=ih_c, json={
        "stages": ["series_c"], "subsectors": ["biotech"], "geographies": ["USA"],
    }).status_code == 200

    # 4. Run listing event twice -> must dedupe to 1 notification for Investor A only!
    with factory() as db:
        first_count = notify_matching_investors_sync(db, sid)
        second_count = notify_matching_investors_sync(db, sid)
        assert first_count == 1
        assert second_count == 1
        notifs_a = list(db.scalars(select(Notification).where(
            Notification.user_id == iuid_a,
            Notification.title == "New company listed",
        )).all())
        notifs_b = list(db.scalars(select(Notification).where(
            Notification.user_id == iuid_b,
            Notification.title == "New company listed",
        )).all())
        notifs_c = list(db.scalars(select(Notification).where(
            Notification.user_id == iuid_c,
            Notification.title == "New company listed",
        )).all())
        assert len(notifs_a) == 1  # deduped!
        assert len(notifs_b) == 0  # consent denied
        assert len(notifs_c) == 0  # incompatible

    # 5. Investor A expresses interest -> founder notified, hidden contact stripped
    intr_res = api.post("/api/v1/interests", headers=ih_a, json={
        "startup_id": sid,
        "status": "intro_requested",
        "firm": "Alpha VC",
        "thesis": "Indian payments infra",
        "email": "secret@alphavc.in",
        "phone": "+91-99999-99999",
    })
    assert intr_res.status_code == 201, intr_res.text
    iid = intr_res.json()["id"]
    assert intr_res.json()["conversation_id"] is None  # no thread before acceptance!

    f_list = api.get("/api/v1/interests", headers=fh).json()["interests"]
    assert len(f_list) == 1
    assert "email" not in f_list[0]["shared_profile"]
    assert "phone" not in f_list[0]["shared_profile"]

    # 6. Founder accepts -> conversation opens
    acc = api.post(f"/api/v1/interests/{iid}/respond", headers=fh, json={"decision": "accept"})
    assert acc.status_code == 200, acc.text
    conv_id = acc.json()["conversation_id"]
    assert conv_id is not None

    # 7. Investor A sends message; Founder reads & replies
    m1 = api.post(f"/api/v1/conversations/{conv_id}/messages", headers=ih_a, json={"body": "Hello founder!"})
    assert m1.status_code == 201
    # Non-participant (Investor C) blocked with 403!
    assert api.get(f"/api/v1/conversations/{conv_id}/messages", headers=ih_c).status_code == 403

    read_res = api.post(f"/api/v1/conversations/{conv_id}/read", headers=fh)
    assert read_res.status_code == 200 and read_res.json()["marked_read"] == 1
    m2 = api.post(f"/api/v1/conversations/{conv_id}/messages", headers=fh, json={"body": "Thanks for reaching out!"})
    assert m2.status_code == 201

    # 8. Investor records investment claim -> founder notified with claim notice
    inv_res = api.post(f"/api/v1/interests/{iid}/mark-invested", headers=ih_a)
    assert inv_res.status_code == 200
    assert inv_res.json()["status"] == "invested"
    assert "not a verified bank transaction" in inv_res.json()["claim_notice"].lower()

    # 9. Block stops sending
    assert api.post(f"/api/v1/conversations/{conv_id}/block", headers=fh).status_code == 200
    assert api.post(f"/api/v1/conversations/{conv_id}/messages", headers=ih_a, json={"body": "blocked?"}).status_code == 403

    # 10. Report sets flag cleanly
    rep = api.post(f"/api/v1/conversations/{conv_id}/report", headers=fh, json={"reason": "Unwanted pitch"})
    assert rep.status_code == 200 and rep.json()["is_reported"] is True


def test_phase5_decline_blocks_thread_and_rate_limit(client):
    api, _factory = client
    fh, _fuid, sid = _create_listed_startup(api, "p5-rl-f@example.com")
    ih, _iuid = register(api, "p5-rl-i@example.com", "investor")
    grant(api, ih, "investor_matching")

    # Decline flow -> no conversation thread created
    intr = api.post("/api/v1/interests", headers=ih, json={"startup_id": sid, "status": "interested"}).json()
    dec = api.post(f"/api/v1/interests/{intr['id']}/respond", headers=fh, json={"decision": "decline"})
    assert dec.status_code == 200 and dec.json()["status"] == "declined"
    assert dec.json()["conversation_id"] is None

    # Accept -> verify 30/min rate limit triggers 429 on 31st send
    acc = api.post(f"/api/v1/interests/{intr['id']}/respond", headers=fh, json={"decision": "accept"})
    cid = acc.json()["conversation_id"]
    statuses = [
        api.post(f"/api/v1/conversations/{cid}/messages", headers=ih, json={"body": f"msg {i}"}).status_code
        for i in range(31)
    ]
    assert statuses[:30] == [201] * 30
    assert statuses[30] == 429
