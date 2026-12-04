from sqlalchemy import select

from app.models import InvestorMatch, Notification, User


PASSWORD = "strong-pass-12345"


def register(client, email, role):
    response = client.post("/api/v1/auth/register", json={
        "email": email, "password": PASSWORD, "role": role,
        "consents": [{"purpose": "account_storage", "granted": True}],
    })
    assert response.status_code == 201
    token = client.post("/api/v1/auth/token", json={"email": email, "password": PASSWORD})
    assert token.status_code == 200
    return {"Authorization": f"Bearer {token.json()['access_token']}"}, response.json()["user_id"]


def grant(client, headers, purpose):
    response = client.post("/api/v1/consents", headers=headers, json={
        "purpose": purpose, "granted": True,
    })
    assert response.status_code == 201


def startup_payload(**overrides):
    payload = {
        "name": "Northstar Payments", "stage": "seed", "subsector": "payments",
        "geography": "India", "raise_amount": 3.0, "thesis": "merchant payment tools",
        "profile_visibility": "public",
        "evidence": {"pitch_deck": {"verification_status": "self_attested"}},
    }
    return payload | overrides


def test_health_route_is_public(client):
    api, _factory = client
    assert api.get("/health").json() == {"status": "ok"}


def test_auth_profile_startup_and_role_authorization(client):
    api, _factory = client
    founder_headers, founder_id = register(api, "founder@example.in", "founder")
    investor_headers, _ = register(api, "investor@example.in", "investor")
    grant(api, founder_headers, "profile_storage")
    grant(api, founder_headers, "profile_discovery")
    assert api.get("/api/v1/founders/me/profile").status_code == 401
    assert api.get("/api/v1/founders/me/profile", headers=investor_headers).status_code == 403
    updated = api.put("/api/v1/founders/me/profile", headers=founder_headers,
                      json={"display_name": "A Founder", "contact_data": {"phone": "private"}})
    assert updated.status_code == 200
    created = api.post("/api/v1/startups", headers=founder_headers, json=startup_payload())
    assert created.status_code == 201
    startup_id = created.json()["startup_id"]
    assert api.get(f"/api/v1/startups/{startup_id}", headers=investor_headers).status_code == 200
    assert api.put("/api/v1/startups/me", headers=founder_headers, json=startup_payload(name="Updated")).status_code == 200
    assert api.get("/api/v1/founders/me/profile", headers=founder_headers).json()["user_id"] == founder_id
    assert api.get(f"/api/v1/startups/{startup_id}").status_code == 401


def test_auth_validation_and_duplicate_registration(client):
    api, _factory = client
    assert api.post("/api/v1/auth/register", json={
        "email": "bad", "password": "short", "role": "admin", "consents": []
    }).status_code == 422
    register(api, "same@example.in", "founder")
    assert api.post("/api/v1/auth/register", json={
        "email": "same@example.in", "password": PASSWORD, "role": "founder",
        "consents": [{"purpose": "account_storage", "granted": True}],
    }).status_code == 409
    assert api.post("/api/v1/auth/token", json={
        "email": "same@example.in", "password": "wrong"
    }).status_code == 401


def test_purpose_specific_consents_gate_profile_and_discovery(client):
    api, _factory = client
    founder_headers, _ = register(api, "consentfounder@example.in", "founder")
    assert api.post("/api/v1/startups", headers=founder_headers,
                    json=startup_payload(profile_visibility="private")).status_code == 403
    grant(api, founder_headers, "profile_storage")
    assert api.post("/api/v1/startups", headers=founder_headers,
                    json=startup_payload(profile_visibility="private")).status_code == 201
    assert api.put("/api/v1/startups/me", headers=founder_headers,
                   json=startup_payload(profile_visibility="public")).status_code == 403
    grant(api, founder_headers, "profile_discovery")
    updated = api.put("/api/v1/startups/me", headers=founder_headers,
                      json=startup_payload(profile_visibility="public"))
    assert updated.status_code == 200
    api.delete("/api/v1/consents/profile_discovery", headers=founder_headers)
    investor_headers, _ = register(api, "consentinvestor@example.in", "investor")
    assert api.get(f"/api/v1/startups/{updated.json()['startup_id']}",
                   headers=investor_headers).status_code == 404


def test_investor_preferences_and_ranked_matches(client):
    api, _factory = client
    founder_headers, _ = register(api, "founder2@example.in", "founder")
    investor_headers, investor_id = register(api, "investor2@example.in", "investor")
    grant(api, founder_headers, "profile_storage")
    grant(api, founder_headers, "profile_discovery")
    grant(api, investor_headers, "investor_matching")
    api.post("/api/v1/startups", headers=founder_headers, json=startup_payload())
    assert api.get("/api/v1/matches", headers=investor_headers).status_code == 409
    preference = {
        "stages": ["seed"], "subsectors": ["payments"], "geographies": ["India"],
        "ticket_min": 1, "ticket_max": 5, "thesis_terms": ["merchant"],
    }
    assert api.put("/api/v1/investors/me/preferences", headers=investor_headers, json=preference).status_code == 200
    assert api.get("/api/v1/investors/me/preferences", headers=investor_headers).json()["stages"] == ["seed"]
    matches = api.get("/api/v1/matches", headers=investor_headers).json()
    assert matches["matches"][0]["startup_id"]
    assert matches["matches"][0]["is_probability"] is False
    with _factory() as session:
        persisted = session.scalar(select(InvestorMatch).where(InvestorMatch.investor_id == investor_id))
        assert persisted is not None
        assert persisted.compatibility_score == matches["matches"][0]["compatibility_score"]
    assert api.get("/api/v1/investors/me/preferences", headers=founder_headers).status_code == 403
    assert api.put("/api/v1/investors/me/preferences", headers=investor_headers, json={
        "ticket_min": 10, "ticket_max": 2
    }).status_code == 422


def test_pitch_upload_metadata_and_validation(client):
    api, _factory = client
    headers, _ = register(api, "deck@example.in", "founder")
    grant(api, headers, "document_storage")
    bad = api.post("/api/v1/pitch-decks", headers=headers, files={
        "file": ("malware.exe", b"nope", "application/octet-stream")
    })
    assert bad.status_code == 415
    created = api.post("/api/v1/pitch-decks", headers=headers, files={
        "file": ("pitch.pdf", b"%PDF-1.7 demo", "application/pdf")
    })
    assert created.status_code == 201
    deck_id = created.json()["deck_id"]
    assert api.get(f"/api/v1/pitch-decks/{deck_id}", headers=headers).json()["status"] == "uploaded"
    other, _ = register(api, "other@example.in", "founder")
    assert api.get(f"/api/v1/pitch-decks/{deck_id}", headers=other).status_code == 404


def test_score_jobs_keep_readiness_separate_and_handle_queue_failures(client, monkeypatch):
    api, _factory = client
    headers, _ = register(api, "scorer@example.in", "founder")
    grant(api, headers, "profile_storage")
    grant(api, headers, "profile_discovery")
    grant(api, headers, "model_scoring")
    assert api.post("/api/v1/scores/predict", headers=headers).status_code == 409
    api.post("/api/v1/startups", headers=headers, json=startup_payload())
    monkeypatch.setattr("app.api.v1.router.score_startup.delay", lambda _job_id: None)
    accepted = api.post("/api/v1/scores/predict", headers=headers)
    assert accepted.status_code == 202
    payload = accepted.json()
    assert payload["funding_probability"] is None
    assert payload["horizon_months"] == 12
    assert payload["founder_readiness"]["is_prediction"] is False
    assert payload["founder_readiness"]["funding_probability_influenced"] is False
    assert api.get(f"/api/v1/scores/jobs/{payload['job_id']}", headers=headers).status_code == 200
    assert api.get(f"/api/v1/scores/jobs/{payload['job_id']}").status_code == 401
    monkeypatch.setattr("app.api.v1.router.score_startup.delay", lambda _job_id: (_ for _ in ()).throw(RuntimeError()))
    assert api.post("/api/v1/scores/predict", headers=headers).status_code == 503


def test_consent_notifications_and_privacy_export_erasure(client):
    api, factory = client
    headers, user_id = register(api, "privacy@example.in", "founder")
    granted = api.post("/api/v1/consents", headers=headers, json={
        "purpose": "model_scoring", "granted": True,
    })
    assert granted.status_code == 201
    assert any(item["purpose"] == "model_scoring" and item["granted"]
               for item in api.get("/api/v1/consents", headers=headers).json())
    assert api.delete("/api/v1/consents/model_scoring", headers=headers).json()["granted"] is False
    assert any(item["purpose"] == "model_scoring" and not item["granted"]
               for item in api.get("/api/v1/consents", headers=headers).json())
    with factory() as db:
        db.add(Notification(user_id=user_id, title="Profile update", body="A safe notification"))
        db.commit()
        user = db.get(User, user_id)
        notification_id = db.query(Notification).filter_by(user_id=user_id).one().id
    notifications = api.get("/api/v1/notifications", headers=headers).json()
    assert notifications[0]["title"] == "Profile update"
    assert api.patch(f"/api/v1/notifications/{notification_id}/read", headers=headers).json()["read"] is True
    assert api.patch(f"/api/v1/notifications/{notification_id}/read", headers={
        "Authorization": "Bearer invalid"
    }).status_code == 401
    exported = api.get("/api/v1/privacy/export", headers=headers)
    assert exported.status_code == 200
    assert exported.json()["user"]["email"] == "privacy@example.in"
    assert exported.json()["document_store"][0]["owner_user_id"] == user_id
    assert "password_hash" not in exported.text
    erased = api.delete("/api/v1/privacy/account", headers=headers)
    assert erased.status_code == 204
    assert api.get("/api/v1/founders/me/profile", headers=headers).status_code == 401
    assert user is not None


def test_privacy_export_store_failure_is_explicit(client, monkeypatch):
    api, _factory = client
    headers, _ = register(api, "exportfail@example.in", "founder")

    class BrokenStore:
        def find_user_documents(self, _user_id):
            raise RuntimeError("private backend exception")
        def close(self):
            pass

    def broken_store():
        yield BrokenStore()

    from app.api.v1.router import _document_store
    from app.main import app
    app.dependency_overrides[_document_store] = broken_store
    response = api.get("/api/v1/privacy/export", headers=headers)
    assert response.status_code == 503
    assert "incomplete" in response.json()["detail"]


def test_grounded_assistant_cites_policy_and_declines_unknown_market_facts(client):
    api, _factory = client
    headers, _ = register(api, "assistant@example.in", "founder")
    answer = api.post("/api/v1/assistant/ask", headers=headers, json={
        "question": "What does founder readiness mean?"
    })
    assert answer.status_code == 200
    assert answer.json()["citations"] == ["ml/src/readiness/service.py"]
    refused = api.post("/api/v1/assistant/ask", headers=headers, json={
        "question": "What is the current Indian fintech market size?"
    })
    assert refused.json()["grounding_status"] == "insufficient_attributable_data"
    assert refused.json()["citations"] == []


def test_celery_task_marks_missing_model_as_failed(client, monkeypatch, tmp_path):
    api, factory = client
    headers, _ = register(api, "worker@example.in", "founder")
    grant(api, headers, "profile_storage")
    api.post("/api/v1/startups", headers=headers, json=startup_payload(profile_visibility="private"))
    captured = []
    monkeypatch.setattr("app.api.v1.router.score_startup.delay", lambda job_id: captured.append(job_id))
    accepted = api.post("/api/v1/scores/predict", headers=headers)
    assert accepted.status_code == 403
    grant(api, headers, "model_scoring")
    accepted = api.post("/api/v1/scores/predict", headers=headers)
    assert accepted.status_code == 202
    monkeypatch.setattr("app.workers.tasks.get_session_factory", lambda: factory)
    monkeypatch.setattr("app.workers.tasks.settings.model_dir", str(tmp_path / "empty-models"))
    from app.workers.tasks import score_startup
    result = score_startup.run(captured[0])
    assert result["status"] == "failed"
    assert result["error_code"] == "MODEL_UNAVAILABLE"
