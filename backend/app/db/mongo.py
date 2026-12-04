from typing import Any

from pymongo import MongoClient

from app.core.config import settings


class DocumentStore:
    """MongoDB stores flexible raw ingestions and extraction artifacts only."""

    def __init__(self) -> None:
        if not settings.mongodb_uri:
            raise RuntimeError("MONGODB_URI is required for document-store operations")
        self.client = MongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=3000)
        self.database = self.client[settings.mongodb_database]
        self.database["artifacts"].create_index("owner_user_id", name="ix_artifacts_owner_user_id")
        self.database["market_series"].create_index(
            [("series_id", 1), ("period", 1)], name="ix_market_series_lookup"
        )

    def find_user_documents(self, user_id: str) -> list[dict[str, Any]]:
        return list(self.database["artifacts"].find({"owner_user_id": user_id}, {"_id": 0}))

    def erase_user_documents(self, user_id: str) -> None:
        self.database["artifacts"].delete_many({"owner_user_id": user_id})

    def close(self) -> None:
        self.client.close()
