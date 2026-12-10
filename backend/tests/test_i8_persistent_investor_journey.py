from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import NullPool
from fastapi.testclient import TestClient

from app.core.config import settings
from app.db.database import Base, get_db
from app.main import app


def _make_engine(path):
    engine = create_engine(
        f"sqlite:///{path}", connect_args={"check_same_thread": False}, poolclass=NullPool,
    )

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _record):
        connection.execute("PRAGMA foreign_keys=ON")

    return engine


def _register(client, role, email):
    consents = [{"purpose": "account_storage", "granted": True}]
    if role == "investor":
        consents.extend([
            {"purpose": "investor_matching", "granted": True},
            {"purpose": "investor_discovery", "granted": True},
            {"purpose": "company_data_storage", "granted": True},
        ])
    registered = client.post("/api/v1/auth/register", json={
        "display_name": f"SYNTHETIC DEMO {role.title()}", "email": email,
        "password": "persistent-demo-pass-123", "role": role, "consents": consents,
    })
    assert registered.status_code == 201
    token = client.post("/api/v1/auth/token", json={
        "email": email, "password": "persistent-demo-pass-123",
    })
    assert token.status_code == 200
    return {"Authorization": f"Bearer {token.json()['access_token']}"}


def test_synthetic_investor_data_survives_api_and_database_reopen(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret_key", "isolated-i8-test-secret-value-123456")
    db_path = tmp_path / "investor-i8-isolated.sqlite3"
    engine = _make_engine(db_path)
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def override_db():
        with factory() as session:
            yield session

    original_overrides = app.dependency_overrides.copy()
    app.dependency_overrides[get_db] = override_db
    try:
        with TestClient(app) as client:
            founder = _register(client, "founder", "i8-persist-founder@example.in")
            investor = _register(client, "investor", "i8-persist-investor@example.in")
            startup = client.post("/api/v1/startups", headers=founder, json={
                "name": "SYNTHETIC DEMO Persistent Startup", "stage": "seed",
                "subsector": "payments", "geography": "India", "raise_amount": 2,
                "raise_amount_unit": "INR_CRORE", "thesis": "SYNTHETIC DEMO test profile",
                "profile_visibility": "public",
            })
            assert startup.status_code == 201
            startup_id = startup.json()["startup_id"]
            transaction = client.post("/api/v1/investors/me/portfolio/transactions", headers=investor, json={
                "startup_id": startup_id, "transaction_type": "investment", "amount": 1000000,
                "transacted_at": "2025-01-01T00:00:00Z", "source_note": "SYNTHETIC DEMO",
            })
            assert transaction.status_code == 201
            valuation = client.post("/api/v1/investors/me/portfolio/valuations", headers=investor, json={
                "startup_id": startup_id, "value": 1500000,
                "valued_at": "2025-06-01T00:00:00Z", "source_note": "SYNTHETIC DEMO",
            })
            assert valuation.status_code == 201
            note = client.post("/api/v1/investors/me/diligence-notes", headers=investor, json={
                "startup_id": startup_id, "content": "SYNTHETIC DEMO persisted diligence note",
            })
            assert note.status_code == 201
            assert client.get("/api/v1/investors/me/dashboard", headers=investor).json()["portfolio"]["moic"] == 1.5

        engine.dispose()
        engine = _make_engine(db_path)
        factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
        app.dependency_overrides[get_db] = override_db
        with TestClient(app) as reopened_client:
            investor = reopened_client.post("/api/v1/auth/token", json={
                "email": "i8-persist-investor@example.in", "password": "persistent-demo-pass-123",
            })
            assert investor.status_code == 200
            headers = {"Authorization": f"Bearer {investor.json()['access_token']}"}
            portfolio = reopened_client.get("/api/v1/investors/me/portfolio", headers=headers)
            assert portfolio.status_code == 200
            assert portfolio.json()["summary"]["total_invested"] == 1000000
            assert len(portfolio.json()["transactions"]) == 1
            dashboard = reopened_client.get("/api/v1/investors/me/dashboard", headers=headers)
            assert dashboard.json()["portfolio"]["current_valuation"] == 1500000
            saved_note = reopened_client.get(
                f"/api/v1/investors/me/diligence-notes?startup_id={startup_id}", headers=headers,
            )
            assert saved_note.json()[0]["content"] == "SYNTHETIC DEMO persisted diligence note"
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(original_overrides)
        engine.dispose()
