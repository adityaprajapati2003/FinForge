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
from app.core.rate_limit import rate_limiter
from app.db.database import Base, get_db
from app.main import app
from app.models import *  # noqa: F403


class FakeDocumentStore:
    def __init__(self):
        self.datasets = {}

    def find_user_documents(self, user_id):
        return [
            {"owner_user_id": user_id, "kind": "test_artifact"},
            *[
                document
                for (owner_id, _dataset_type), document in self.datasets.items()
                if owner_id == user_id
            ],
        ]

    def find_company_dataset(self, user_id, dataset_type):
        return self.datasets.get((user_id, dataset_type))

    def replace_company_dataset(self, user_id, dataset_type, document):
        self.datasets[(user_id, dataset_type)] = {
            "owner_user_id": user_id,
            "dataset_type": dataset_type,
            **document,
        }

    def delete_company_dataset(self, user_id, dataset_type):
        self.datasets.pop((user_id, dataset_type), None)

    def erase_user_documents(self, user_id):
        self.erased_user_id = user_id
        self.datasets = {
            key: value for key, value in self.datasets.items() if key[0] != user_id
        }

    def close(self):
        pass


@pytest.fixture
def client(tmp_path, monkeypatch):
    rate_limiter.reset()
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
    document_store = FakeDocumentStore()

    def override_db():
        with factory() as session:
            yield session

    def override_documents():
        yield document_store

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[_document_store] = override_documents
    with TestClient(app) as test_client:
        yield test_client, factory
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()
