from threading import Lock
from typing import Any

from pymongo import MongoClient

from app.core.config import settings

_mongo_lock = Lock()
_clients: dict[str, MongoClient] = {}
_initialized_dbs: set[tuple[str, str]] = set()


def _get_mongo_client(uri: str) -> MongoClient:
    with _mongo_lock:
        client = _clients.get(uri)
        if client is None:
            client = MongoClient(uri, serverSelectionTimeoutMS=3000)
            _clients[uri] = client
        return client


def close_mongo_clients() -> None:
    with _mongo_lock:
        for client in _clients.values():
            client.close()
        _clients.clear()
        _initialized_dbs.clear()


class DocumentStore:
    """MongoDB stores flexible raw ingestions and extraction artifacts only."""

    def __init__(self) -> None:
        if not settings.mongodb_uri:
            raise RuntimeError("MONGODB_URI is required for document-store operations")
        self.client = _get_mongo_client(settings.mongodb_uri)
        self.database = self.client[settings.mongodb_database]
        db_key = (settings.mongodb_uri, settings.mongodb_database)
        with _mongo_lock:
            if db_key not in _initialized_dbs:
                self.database["artifacts"].create_index("owner_user_id", name="ix_artifacts_owner_user_id")
                self.database["company_datasets"].create_index(
                    [("owner_user_id", 1), ("dataset_type", 1)],
                    unique=True,
                    name="uq_company_datasets_owner_type",
                )
                self.database["market_series"].create_index(
                    [("series_id", 1), ("period", 1)], name="ix_market_series_lookup"
                )
                _initialized_dbs.add(db_key)

    def find_user_documents(self, user_id: str) -> list[dict[str, Any]]:
        artifacts = list(self.database["artifacts"].find({"owner_user_id": user_id}, {"_id": 0}))
        company_data = list(
            self.database["company_datasets"].find({"owner_user_id": user_id}, {"_id": 0})
        )
        return artifacts + company_data

    def find_company_dataset(self, user_id: str, dataset_type: str) -> dict[str, Any] | None:
        return self.database["company_datasets"].find_one(
            {"owner_user_id": user_id, "dataset_type": dataset_type}, {"_id": 0}
        )

    def replace_company_dataset(
        self, user_id: str, dataset_type: str, document: dict[str, Any]
    ) -> None:
        self.database["company_datasets"].replace_one(
            {"owner_user_id": user_id, "dataset_type": dataset_type},
            {"owner_user_id": user_id, "dataset_type": dataset_type, **document},
            upsert=True,
        )

    def delete_company_dataset(self, user_id: str, dataset_type: str) -> None:
        self.database["company_datasets"].delete_many(
            {"owner_user_id": user_id, "dataset_type": dataset_type}
        )

    def erase_user_documents(self, user_id: str) -> None:
        self.database["artifacts"].delete_many({"owner_user_id": user_id})
        self.database["company_datasets"].delete_many({"owner_user_id": user_id})

    def close(self) -> None:
        """Shared MongoClient is closed on application shutdown."""
        return None
