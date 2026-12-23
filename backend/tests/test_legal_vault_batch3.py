"""Tests for Batch 3 Legal Document Vault, sharing, audit trail, ML status, and AI key hygiene."""

from __future__ import annotations

from app.models import Startup
from app.services.ai_agent import check_ai_provider_health
from tests.test_api import grant, register, startup_payload

MINIMAL_PDF = (
    b"%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
    b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n"
    b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >> endobj\n"
    b"trailer << /Root 1 0 R >>\n%%EOF"
)


def test_legal_vault_upload_share_auth_audit_and_evidence(client):
    api, factory = client
    fh, fuid = register(api, "lv-founder@example.com", "founder")
    ih_ok, iuid_ok = register(api, "lv-inv1@example.com", "investor")
    ih_no, _iuid_no = register(api, "lv-inv2@example.com", "investor")
    grant(api, fh, "profile_storage")
    grant(api, fh, "document_storage")

    s_res = api.post("/api/v1/startups", headers=fh, json=startup_payload())
    assert s_res.status_code == 201
    sid = s_res.json()["startup_id"]

    # Reject mismatched magic bytes
    bad = api.post(
        "/api/v1/founders/me/legal-documents",
        headers=fh,
        files={"file": ("fake.pdf", b"NOTAPDF", "application/pdf")},
        data={"category": "incorporation", "title": "Fake"},
    )
    assert bad.status_code == 422

    # Valid upload -> self_reported, private, derives incorporation_document evidence
    up = api.post(
        "/api/v1/founders/me/legal-documents",
        headers=fh,
        files={"file": ("coi.pdf", MINIMAL_PDF, "application/pdf")},
        data={"category": "incorporation", "title": "Certificate of Incorporation"},
    )
    assert up.status_code == 201, up.text
    doc = up.json()
    assert doc["verification_status"] == "self_reported"
    assert doc["visibility"] == "private"
    doc_id = doc["id"]

    with factory() as db:
        ev = db.get(Startup, sid).evidence
        assert ev["incorporation_document"]["verification_status"] == "self_reported"

    # Unshared investor gets 403
    assert api.get(f"/api/v1/investors/me/shared-legal-documents/{doc_id}/download", headers=ih_ok).status_code == 403
    assert api.get(f"/api/v1/investors/me/shared-legal-documents/{doc_id}/download", headers=ih_no).status_code == 403

    # Share explicitly with inv1 -> inv1 can list (with company/founder/shared_at) & download; inv2 still 403!
    sh = api.post(f"/api/v1/founders/me/legal-documents/{doc_id}/share", headers=fh, json={"investor_id": iuid_ok})
    assert sh.status_code == 201
    shared_list = api.get("/api/v1/investors/me/shared-legal-documents", headers=ih_ok).json()["documents"]
    assert len(shared_list) == 1
    assert shared_list[0]["company_name"] == s_res.json()["name"]
    assert shared_list[0]["founder_name"] == "Founder Test Account"
    assert shared_list[0]["shared_at"]
    assert shared_list[0]["visibility"] == "shared_only"
    assert len(api.get("/api/v1/investors/me/shared-legal-documents", headers=ih_no).json()["documents"]) == 0
    assert api.get(f"/api/v1/investors/me/shared-legal-documents/{doc_id}/download", headers=ih_ok).status_code == 200
    assert api.get(f"/api/v1/investors/me/shared-legal-documents/{doc_id}/download", headers=ih_no).status_code == 403

    # Audit trail records uploaded, shared, downloaded (including investor actor)
    audit = api.get(f"/api/v1/founders/me/legal-documents/{doc_id}/audit", headers=fh).json()["audit_logs"]
    actions = {l["action"] for l in audit}
    assert {"uploaded", "shared", "downloaded"}.issubset(actions)
    assert any(l["action"] == "downloaded" and l["actor_user_id"] == iuid_ok for l in audit)

    # Revoke share -> inv1 gets 403 again, list empty, and unshared audit recorded
    assert api.delete(f"/api/v1/founders/me/legal-documents/{doc_id}/share/{iuid_ok}", headers=fh).status_code == 204
    assert len(api.get("/api/v1/investors/me/shared-legal-documents", headers=ih_ok).json()["documents"]) == 0
    assert api.get(f"/api/v1/investors/me/shared-legal-documents/{doc_id}/download", headers=ih_ok).status_code == 403
    audit_after_revoke = api.get(f"/api/v1/founders/me/legal-documents/{doc_id}/audit", headers=fh).json()["audit_logs"]
    assert any(l["action"] == "unshared" and l["target_user_id"] == iuid_ok for l in audit_after_revoke)

    # Delete document
    assert api.delete(f"/api/v1/founders/me/legal-documents/{doc_id}", headers=fh).status_code == 204


def test_ml_status_and_ai_health_never_leak_secrets(client, monkeypatch):
    api, _ = client
    fh, _ = register(api, "mlstat@example.com", "founder")
    res = api.get("/api/v1/ml/status", headers=fh)
    assert res.status_code == 200
    body = res.json()
    assert body["outputs_separated"] is True
    assert body["founder_readiness"]["is_prediction"] is False
    assert body["fairness_audit"]["status"] == "not_computed"

    from app.core.config import settings
    monkeypatch.setattr(settings, "ai_provider", "gemini")
    monkeypatch.setattr(settings, "gemini_api_key", "TOP_SECRET_KEY_VALUE_12345")
    monkeypatch.setattr(settings, "gemini_model", "nonexistent-model-xyz")
    health = check_ai_provider_health()
    assert "TOP_SECRET_KEY_VALUE_12345" not in str(health)
    assert health["fallback"] == "deterministic"
