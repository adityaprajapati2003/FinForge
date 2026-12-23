import hashlib
from app.models import Notification, PredictionJob, Startup
from app.services.notifications import notify_user


def _register_and_auth(client, email, role="founder"):
    consents = [{"purpose": "account_storage", "granted": True}]
    if role == "investor":
        consents.extend([
            {"purpose": "investor_matching", "granted": True},
            {"purpose": "investor_discovery", "granted": True},
        ])
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword!123",
            "role": role,
            "display_name": f"{role.title()} Tester",
            "consents": consents,
        },
    )
    assert reg.status_code == 201, reg.text
    tok = client.post(
        "/api/v1/auth/token",
        json={"email": email, "password": "StrongPassword!123"},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {tok}"}, reg.json()["user_id"]


def test_notification_lifecycle_dedup_pagination_isolation_and_mark_all(client):
    api, factory = client
    f1_h, f1_id = _register_and_auth(api, "notif-f1@example.com", "founder")
    f2_h, f2_id = _register_and_auth(api, "notif-f2@example.com", "founder")

    # 1. Deduplication via event_key + in-app preference enforcement
    with factory() as db:
        n1 = notify_user(
            db,
            f1_id,
            title="Duplicate check",
            body="First delivery",
            category="sales",
            priority="high",
            action_url="/founder/dashboard",
            event_key="sales_evt_unique_1",
            commit=True,
        )
        n2 = notify_user(
            db,
            f1_id,
            title="Duplicate check",
            body="Second delivery should be ignored",
            category="sales",
            priority="high",
            action_url="/founder/dashboard",
            event_key="sales_evt_unique_1",
            commit=True,
        )
        assert n1 is not None and n2 is None

        # Seed two more notifications in different categories for pagination & filtering
        notify_user(db, f1_id, title="Doc check", body="Deck stored", category="documents", action_url="/founder/documents", commit=True)
        notify_user(db, f1_id, title="Support ping", body="Ticket opened", category="support", action_url="/support", commit=True)
        notify_user(db, f2_id, title="Other founder", body="Secret notice", category="sales", commit=True)

    # 2. Pagination, metadata, unread count & category filter
    meta = api.get("/api/v1/notifications?include_meta=true&limit=2&offset=0", headers=f1_h)
    assert meta.status_code == 200
    payload = meta.json()
    assert payload["total"] == 3
    assert payload["unread_count"] == 3
    assert payload["has_more"] is True
    assert len(payload["items"]) == 2
    assert all(item["title"] != "Other founder" for item in payload["items"])

    sales_only = api.get("/api/v1/notifications?category=sales", headers=f1_h).json()
    assert len(sales_only) == 1
    assert sales_only[0]["priority"] == "high"
    assert sales_only[0]["action_url"] == "/founder/dashboard"

    # 3. Cross-user isolation on mark-read
    other_id = api.get("/api/v1/notifications", headers=f2_h).json()[0]["id"]
    assert api.patch(f"/api/v1/notifications/{other_id}/read", headers=f1_h).status_code == 404

    # 4. Mark all read clears unread count without touching f2
    marked = api.patch("/api/v1/notifications/read-all", headers=f1_h)
    assert marked.status_code == 200
    assert marked.json()["updated"] == 3
    assert marked.json()["unread_count"] == 0
    assert api.get("/api/v1/notifications/unread-count", headers=f1_h).json()["unread_count"] == 0
    assert api.get("/api/v1/notifications/unread-count", headers=f2_h).json()["unread_count"] == 1


def test_notification_triggers_across_sales_documents_profile_and_scoring(client, monkeypatch):
    api, factory = client
    f_h, f_id = _register_and_auth(api, "notif-trig@example.com", "founder")

    # Profile update triggers profile notification
    prof = api.put("/api/v1/founders/me/profile", headers=f_h, json={"display_name": "Updated Founder", "contact_data": {"location": "Bengaluru"}})
    assert prof.status_code == 200

    # Invalid sales CSV triggers high-priority failure notification
    bad_csv = b"month,revenue\nbad-date,100\n"
    bad_res = api.post(
        "/api/v1/founders/me/company-sales",
        headers=f_h,
        files={"file": ("bad.csv", bad_csv, "text/csv")},
    )
    assert bad_res.status_code == 422

    # Valid sales CSV triggers sales success notification
    good_csv = b"month,revenue\n2024-04,1000\n2024-05,1200\n"
    good_res = api.post(
        "/api/v1/founders/me/company-sales",
        headers=f_h,
        files={"file": ("good.csv", good_csv, "text/csv")},
    )
    assert good_res.status_code == 201

    # Uploading same bad CSV hash again is deduped cleanly
    api.post("/api/v1/founders/me/company-sales", headers=f_h, files={"file": ("bad.csv", bad_csv, "text/csv")})

    # Pitch deck upload triggers documents notification
    deck = api.post(
        "/api/v1/pitch-decks",
        headers=f_h,
        files={"file": ("deck.pdf", b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF", "application/pdf")},
    )
    assert deck.status_code == 201

    # Preference disable blocks subsequent in-app notification for sales
    api.put("/api/v1/notifications/preferences/sales", headers=f_h, json={"in_app_enabled": False, "email_enabled": True})
    good_csv2 = b"month,revenue\n2024-06,1500\n2024-07,1800\n"
    assert api.post("/api/v1/founders/me/company-sales", headers=f_h, files={"file": ("good2.csv", good_csv2, "text/csv")}).status_code == 201

    items = api.get("/api/v1/notifications", headers=f_h).json()
    titles = [item["title"] for item in items]
    assert "Founder profile updated" in titles
    assert "Sales CSV upload failed" in titles
    assert "Sales data updated" in titles
    assert "Document uploaded" in titles
    # Dedup check: only 1 failure notification for bad_csv, and good_csv2 suppressed by in_app_enabled=False
    assert titles.count("Sales CSV upload failed") == 1
    assert titles.count("Sales data updated") == 1
    assert hashlib.sha256(good_csv2).hexdigest()[:16] not in str([i.get("event_key") for i in items])

    # Scoring job notification via worker function
    from app.workers.tasks import score_startup

    monkeypatch.setattr("app.workers.tasks.get_session_factory", lambda: factory)

    with factory() as db:
        startup = Startup(
            founder_id=f_id,
            name="NotifyStartup",
            stage="seed",
            subsector="Fintech",
            geography="India",
            raise_amount=10000000,
            thesis="Test thesis",
            evidence={},
            profile_visibility="private",
        )
        db.add(startup)
        db.flush()
        job = PredictionJob(user_id=f_id, startup_id=startup.id, status="queued")
        db.add(job)
        db.commit()
        jid = job.id
    score_startup.run(jid)
    fund_notifs = api.get("/api/v1/notifications?category=fundability", headers=f_h).json()
    assert len(fund_notifs) == 1
    assert fund_notifs[0]["action_url"] == "/founder/agent"
