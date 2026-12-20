from app.core.rate_limit import rate_limiter


def _register_and_login(api, email: str, role: str, display_name: str) -> tuple[dict[str, str], str]:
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
    assert reg.status_code == 201, reg.text
    token = api.post(
        "/api/v1/auth/token",
        json={"email": email, "password": "StrongPassword!123"},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}, reg.json()["user_id"]


def test_founder_list_document_shares_and_revoke(client):
    rate_limiter.reset()
    api, _ = client
    founder_headers, _ = _register_and_login(api, "f-share-list@example.com", "founder", "Founder Share")
    investor_headers, investor_id = _register_and_login(api, "i-share-list@example.com", "investor", "Investor Share")

    deck = api.post(
        "/api/v1/pitch-decks",
        headers=founder_headers,
        files={"file": ("deck.pdf", b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n", "application/pdf")},
    )
    assert deck.status_code == 201
    deck_id = deck.json()["deck_id"]

    assert api.get("/api/v1/founders/me/document-shares", headers=founder_headers).json() == []
    assert api.get("/api/v1/founders/me/document-shares", headers=investor_headers).status_code == 403

    shared = api.post(
        f"/api/v1/founders/me/document-shares/pitch_deck/{deck_id}",
        headers=founder_headers,
        json={"investor_id": investor_id},
    )
    assert shared.status_code == 201
    share_id = shared.json()["share_id"]

    listed = api.get("/api/v1/founders/me/document-shares", headers=founder_headers).json()
    assert len(listed) == 1
    assert listed[0]["share_id"] == share_id
    assert listed[0]["investor_id"] == investor_id
    assert listed[0]["investor_name"] == "Investor Share"

    revoked = api.delete(f"/api/v1/founders/me/document-shares/{share_id}", headers=founder_headers)
    assert revoked.status_code == 204
    assert api.get("/api/v1/founders/me/document-shares", headers=founder_headers).json() == []
