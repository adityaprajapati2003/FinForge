import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT))

from app.api.v1.router import _document_store
from app.core.config import settings
from app.db.database import Base, get_db
from app.main import app
from app.models import *  # noqa: F403


class FakeDocumentStore:
    def find_user_documents(self, user_id):
        return [{"owner_user_id": user_id, "kind": "test_artifact"}]

    def erase_user_documents(self, user_id):
        self.erased_user_id = user_id

    def close(self):
        pass


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret_key", "test-secret-key-not-for-production-123456")
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path / "uploads"))
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _record):
        connection.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def override_db():
        with factory() as session:
            yield session

    def override_documents():
        yield FakeDocumentStore()

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[_document_store] = override_documents
    with TestClient(app) as test_client:
        yield test_client, factory
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()
