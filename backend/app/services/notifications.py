"""Shared notification dispatch, deduplication, preference enforcement, and Redis pub/sub."""

from __future__ import annotations

import json
import logging
import os
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import AccountNotificationPreference, Notification

logger = logging.getLogger(__name__)

NOTIFICATION_CATEGORIES = frozenset({
    "account_security",
    "documents",
    "matching",
    "support",
    "product_updates",
    "sales",
    "ai_agents",
    "fundability",
    "profile",
    "system",
})

NOTIFICATION_PRIORITIES = frozenset({"low", "normal", "high", "urgent"})


def notification_channel(user_id: str) -> str:
    return f"finforge:notifications:{user_id}"


def serialize_notification(item: Notification) -> dict[str, Any]:
    return {
        "id": item.id,
        "title": item.title,
        "body": item.body,
        "read": bool(item.read),
        "category": getattr(item, "category", None) or "system",
        "priority": getattr(item, "priority", None) or "normal",
        "action_url": getattr(item, "action_url", None),
        "created_at": item.created_at.isoformat(),
    }


def publish_notification_event(user_id: str, payload: dict[str, Any]) -> None:
    """Best-effort publish of a notification payload to Redis pub/sub for SSE subscribers."""
    if os.getenv("PYTEST_CURRENT_TEST") or not settings.redis_url:
        return
    try:
        import redis

        client = redis.Redis.from_url(settings.redis_url, decode_responses=True, socket_timeout=1.5)
        try:
            client.publish(notification_channel(user_id), json.dumps(payload))
        finally:
            client.close()
    except Exception:
        logger.debug("Redis notification publish skipped", exc_info=True)


def notify_user(
    db: Session,
    user_id: str,
    *,
    title: str,
    body: str = "",
    category: str = "system",
    priority: str = "normal",
    action_url: str | None = None,
    event_key: str | None = None,
    commit: bool = False,
    dispatch_email: bool = True,
) -> Notification | None:
    """Persist an in-app notification honoring duplicate prevention, category preferences, email dispatch, and SSE push."""
    resolved_category = category if category in NOTIFICATION_CATEGORIES else "system"
    resolved_priority = priority if priority in NOTIFICATION_PRIORITIES else "normal"
    clean_event_key = event_key[:120] if event_key else None

    if clean_event_key:
        existing = db.scalar(
            select(Notification).where(
                Notification.user_id == user_id,
                Notification.event_key == clean_event_key,
            )
        )
        if existing is not None:
            return None

    preference = db.get(AccountNotificationPreference, (user_id, resolved_category))
    in_app_allowed = preference is None or bool(preference.in_app_enabled)
    email_allowed = bool(preference and preference.email_enabled)

    notification: Notification | None = None
    if in_app_allowed:
        notification = Notification(
            user_id=user_id,
            title=title[:160],
            body=body,
            category=resolved_category,
            priority=resolved_priority,
            action_url=action_url[:255] if action_url else None,
            event_key=clean_event_key,
        )
        db.add(notification)
        db.flush()
        if commit:
            db.commit()
            db.refresh(notification)
        publish_notification_event(user_id, {"type": "notification", "notification": serialize_notification(notification)})

    if (
        dispatch_email
        and email_allowed
        and settings.smtp_host
        and settings.smtp_sender_email
        and not os.getenv("PYTEST_CURRENT_TEST")
        and settings.redis_url
    ):
        try:
            from app.workers.tasks import send_notification_email

            send_notification_email.delay(user_id, resolved_category, title[:160], body)
        except Exception:
            logger.debug("Email notification queue failed", exc_info=True)

    return notification
