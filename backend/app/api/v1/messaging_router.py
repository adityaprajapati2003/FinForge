"""Phase 5 API router: Startup listing events, investor interest, and consent-gated 1:1 messaging."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from sqlalchemy import desc, or_, select
from sqlalchemy.orm import Session

from app.core.rate_limit import rate_limiter
from app.core.security import current_user, require_role
from app.db.database import get_db
from app.models import (
    Consent,
    Conversation,
    FounderProfile,
    InvestorInterest,
    InvestorPreference,
    InvestorProfile,
    Message,
    Startup,
    User,
)
from app.services.fx import format_ticket_range_inr, normalize_raw_ticket_range
from app.services.notifications import notify_user
from app.services.storage import resolve_upload_path

router = APIRouter(tags=["founder-investor-link"])

MAX_MESSAGE_LENGTH = 2000
MAX_MATCH_NOTIFICATIONS = 200


def _has_active_consent(db: Session, user_id: str, purpose: str) -> bool:
    row = db.scalar(
        select(Consent)
        .where(Consent.user_id == user_id, Consent.purpose == purpose)
        .order_by(desc(Consent.recorded_at))
    )
    return bool(row and row.granted)


def _is_compatible_investor(startup: Startup, pref: InvestorPreference) -> bool:
    """Case-insensitive compatibility check across sector, stage, geography, and ticket range."""
    sub = (startup.subsector or "").strip().lower()
    stage = (startup.stage or "").strip().lower()
    geo = (startup.geography or "").strip().lower()
    raise_amt = float(startup.raise_amount) if startup.raise_amount is not None else None

    if pref.subsectors:
        if sub not in {(s or "").strip().lower() for s in pref.subsectors}:
            return False
    if pref.stages:
        if stage not in {(s or "").strip().lower() for s in pref.stages}:
            return False
    if pref.geographies:
        if geo not in {(g or "").strip().lower() for g in pref.geographies}:
            return False
    if raise_amt is not None:
        if pref.ticket_min is not None and raise_amt < float(pref.ticket_min):
            return False
        if pref.ticket_max is not None and raise_amt > float(pref.ticket_max):
            return False
    return True


def notify_matching_investors_sync(db: Session, startup_id: str) -> int:
    """Notify eligible, opted-in compatible investors when a startup is listed (deduped)."""
    startup = db.get(Startup, startup_id)
    if startup is None or startup.profile_visibility != "public":
        return 0

    prefs = db.scalars(select(InvestorPreference)).all()
    notified = 0
    for pref in prefs:
        if notified >= MAX_MATCH_NOTIFICATIONS:
            break
        if not _has_active_consent(db, pref.user_id, "investor_discovery"):
            continue
        if not _is_compatible_investor(startup, pref):
            continue
        notify_user(
            db,
            pref.user_id,
            title="New company listed",
            body=f"{startup.name} ({startup.stage}, {startup.subsector}) is now listed for investors.",
            category="matching",
            priority="normal",
            action_url=f"/investor/discover?startup={startup.id}",
            event_key=f"startup_listed:{startup.id}:{pref.user_id}",
            commit=False,
        )
        notified += 1
    db.commit()
    return notified


def _serialize_interest(db: Session, item: InvestorInterest, viewer_role: str) -> dict[str, Any]:
    startup = db.get(Startup, item.startup_id)
    inv_profile = db.scalar(select(InvestorProfile).where(InvestorProfile.user_id == item.investor_id))
    conv = db.scalar(select(Conversation).where(Conversation.interest_id == item.id))
    shared = dict(item.shared_profile or {})
    if shared.get("ticket_range"):
        shared["ticket_range"] = normalize_raw_ticket_range(shared["ticket_range"])
    # Never leak hidden contact details before founder accepts!
    if viewer_role == "founder" and item.status not in {"accepted", "invested"}:
        shared.pop("email", None)
        shared.pop("phone", None)
    inv_org = None
    if inv_profile is not None:
        inv_org = (inv_profile.contact_data or {}).get("organization") or inv_profile.display_name or None
    return {
        "id": item.id,
        "startup_id": item.startup_id,
        "startup_name": startup.name if startup else None,
        "startup_stage": startup.stage if startup else None,
        "startup_subsector": startup.subsector if startup else None,
        "investor_id": item.investor_id,
        "investor_label": shared.get("firm") or inv_org or "Investor",
        "status": item.status,
        "note": item.note,
        "shared_profile": shared,
        "conversation_id": conv.id if conv else None,
        "claim_notice": "Investor-reported claim, not a verified bank transaction." if item.status == "invested" else None,
        "created_at": item.created_at.isoformat() if item.created_at else None,
        "updated_at": item.updated_at.isoformat() if item.updated_at else None,
    }


@router.post("/startups/me/list")
def list_startup_to_investors(
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    if not _has_active_consent(db, user.id, "profile_discovery"):
        raise HTTPException(status_code=403, detail="Active profile_discovery consent is required to list your company.")
    startup = db.scalar(select(Startup).where(Startup.founder_id == user.id))
    if startup is None:
        raise HTTPException(status_code=404, detail="Startup profile not found.")
    missing = [
        f for f in ("name", "subsector", "stage", "geography", "raise_amount")
        if getattr(startup, f) is None or str(getattr(startup, f)).strip() == ""
    ]
    if missing:
        raise HTTPException(status_code=422, detail=f"Complete required profile fields before listing: {', '.join(missing)}")

    startup.profile_visibility = "public"
    db.commit()

    # Dispatch asynchronously via Celery when broker is available; fallback cleanly inline for tests/local
    queued = False
    try:
        from app.workers.tasks import notify_matching_investors_task
        notify_matching_investors_task.delay(startup.id)
        queued = True
    except Exception:
        count = notify_matching_investors_sync(db, startup.id)
        return {"startup_id": startup.id, "listed": True, "queued": False, "notified_investors": count}
    return {"startup_id": startup.id, "listed": True, "queued": queued}


@router.post("/interests", status_code=status.HTTP_201_CREATED)
def express_interest(
    payload: dict,
    user: User = Depends(require_role("investor")),
    db: Session = Depends(get_db),
):
    if not _has_active_consent(db, user.id, "investor_matching"):
        raise HTTPException(status_code=403, detail="Active investor_matching consent is required to express interest.")
    startup_id = str(payload.get("startup_id") or "").strip()
    action = str(payload.get("status") or "interested").strip()
    if action not in {"interested", "intro_requested", "passed"}:
        raise HTTPException(status_code=422, detail="status must be interested, intro_requested, or passed.")
    startup = db.get(Startup, startup_id)
    if startup is None or startup.profile_visibility != "public":
        raise HTTPException(status_code=404, detail="Listed startup not found.")

    inv_profile = db.scalar(select(InvestorProfile).where(InvestorProfile.user_id == user.id))
    pref = db.scalar(select(InvestorPreference).where(InvestorPreference.user_id == user.id))
    shared_profile = {
        "firm": payload.get("firm") or (inv_profile.organization if inv_profile and hasattr(inv_profile, "organization") else None),
        "thesis": payload.get("thesis") or (", ".join(pref.thesis_terms) if pref and pref.thesis_terms else None),
        "ticket_range": (
            format_ticket_range_inr(pref.ticket_min, pref.ticket_max)
            if pref and (pref.ticket_min is not None or pref.ticket_max is not None)
            else None
        ),
    }

    item = db.scalar(
        select(InvestorInterest).where(
            InvestorInterest.investor_id == user.id,
            InvestorInterest.startup_id == startup.id,
        )
    )
    if item is None:
        item = InvestorInterest(
            investor_id=user.id,
            startup_id=startup.id,
            status=action,
            note=str(payload.get("note") or "")[:1000] or None,
            shared_profile={k: v for k, v in shared_profile.items() if v},
        )
        db.add(item)
    else:
        item.status = action
        if "note" in payload:
            item.note = str(payload.get("note") or "")[:1000] or None
        item.shared_profile = {k: v for k, v in shared_profile.items() if v}
    db.commit()
    db.refresh(item)

    if action in {"interested", "intro_requested"}:
        notify_user(
            db,
            startup.founder_id,
            title="An investor is interested in your company",
            body=f"{shared_profile.get('firm') or 'An investor'} expressed interest ({action.replace('_', ' ')}) in {startup.name}.",
            category="matching",
            priority="high",
            action_url="/founder/messages",
            event_key=f"interest:{item.id}:{action}",
            commit=True,
        )
    return _serialize_interest(db, item, "investor")


@router.get("/interests")
def list_interests(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    if user.role == "investor":
        rows = db.scalars(
            select(InvestorInterest)
            .where(InvestorInterest.investor_id == user.id)
            .order_by(desc(InvestorInterest.updated_at))
        ).all()
    else:
        startup_ids = list(db.scalars(select(Startup.id).where(Startup.founder_id == user.id)).all())
        rows = (
            db.scalars(
                select(InvestorInterest)
                .where(InvestorInterest.startup_id.in_(startup_ids))
                .order_by(desc(InvestorInterest.updated_at))
            ).all()
            if startup_ids else []
        )
    return {"interests": [_serialize_interest(db, r, user.role) for r in rows]}


@router.post("/interests/{interest_id}/respond")
def respond_to_interest(
    interest_id: str,
    payload: dict,
    user: User = Depends(require_role("founder")),
    db: Session = Depends(get_db),
):
    item = db.get(InvestorInterest, interest_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Interest record not found.")
    startup = db.get(Startup, item.startup_id)
    if startup is None or startup.founder_id != user.id:
        raise HTTPException(status_code=403, detail="Not authorized to respond to this interest.")
    decision = str(payload.get("decision") or "").strip().lower()
    if decision not in {"accept", "decline"}:
        raise HTTPException(status_code=422, detail="decision must be 'accept' or 'decline'.")

    item.status = "accepted" if decision == "accept" else "declined"
    conv = None
    if decision == "accept":
        conv = db.scalar(
            select(Conversation).where(
                Conversation.founder_id == user.id,
                Conversation.investor_id == item.investor_id,
            )
        )
        if conv is None:
            conv = Conversation(
                founder_id=user.id,
                investor_id=item.investor_id,
                startup_id=startup.id,
                interest_id=item.id,
            )
            db.add(conv)
        else:
            conv.interest_id = item.id
    db.commit()
    if conv:
        db.refresh(conv)
    db.refresh(item)

    notify_user(
        db,
        item.investor_id,
        title=f"Interest {item.status}",
        body=f"{startup.name} has {item.status} your interest request.",
        category="matching",
        priority="normal",
        action_url=f"/investor/messages?conversation={conv.id}" if item.status == "accepted" and conv else "/investor/discover",
        event_key=f"interest_resp:{item.id}:{item.status}",
        commit=True,
    )
    return _serialize_interest(db, item, "founder")


@router.post("/interests/{interest_id}/mark-invested")
def mark_interest_invested(
    interest_id: str,
    user: User = Depends(require_role("investor")),
    db: Session = Depends(get_db),
):
    item = db.get(InvestorInterest, interest_id)
    if item is None or item.investor_id != user.id:
        raise HTTPException(status_code=404, detail="Interest record not found.")
    startup = db.get(Startup, item.startup_id)
    item.status = "invested"
    db.commit()
    db.refresh(item)
    if startup:
        notify_user(
            db,
            startup.founder_id,
            title="Investor recorded an investment claim",
            body=f"An investor marked an investment in {startup.name}. Note: this is an investor-reported claim, not a verified bank transaction.",
            category="matching",
            priority="high",
            action_url="/founder/messages",
            event_key=f"invested:{item.id}",
            commit=True,
        )
    return _serialize_interest(db, item, "investor")


def _counterparty_summary(db: Session, conv: Conversation, user: User) -> dict[str, Any]:
    """Return safe, non-private counterparty identity for the other thread participant."""
    if user.id == conv.founder_id:
        inv_profile = db.scalar(select(InvestorProfile).where(InvestorProfile.user_id == conv.investor_id))
        contact = (inv_profile.contact_data or {}) if inv_profile else {}
        org = (contact.get("organization") or "").strip() or None
        name = (inv_profile.display_name if inv_profile and inv_profile.display_name else None) or org or "Investor"
        has_photo = bool(contact.get("profile_photo_storage_key"))
        return {"name": name, "role": "investor", "org": org, "has_photo": has_photo, "contact": contact}
    founder_profile = db.scalar(select(FounderProfile).where(FounderProfile.user_id == conv.founder_id))
    contact = (founder_profile.contact_data or {}) if founder_profile else {}
    name = (founder_profile.display_name if founder_profile and founder_profile.display_name else None) or "Founder"
    has_photo = bool(contact.get("profile_photo_storage_key"))
    return {"name": name, "role": "founder", "org": None, "has_photo": has_photo, "contact": contact}


@router.get("/conversations")
def list_conversations(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Conversation)
        .where(or_(Conversation.founder_id == user.id, Conversation.investor_id == user.id))
        .order_by(desc(Conversation.updated_at))
    ).all()
    results = []
    for c in rows:
        startup = db.get(Startup, c.startup_id)
        interest = db.get(InvestorInterest, c.interest_id) if c.interest_id else None
        cp = _counterparty_summary(db, c, user)
        last_msg = db.scalar(
            select(Message).where(Message.conversation_id == c.id).order_by(desc(Message.created_at))
        )
        unread = len(
            db.scalars(
                select(Message.id).where(
                    Message.conversation_id == c.id,
                    Message.sender_id != user.id,
                    Message.read_at.is_(None),
                )
            ).all()
        )
        results.append({
            "id": c.id,
            "startup_id": c.startup_id,
            "startup_name": startup.name if startup else "Startup",
            "startup_stage": startup.stage if startup else None,
            "startup_subsector": startup.subsector if startup else None,
            "founder_id": c.founder_id,
            "investor_id": c.investor_id,
            "interest_id": c.interest_id,
            "interest_status": interest.status if interest else "accepted",
            "counterparty_name": cp["name"],
            "counterparty_role": cp["role"],
            "counterparty_org": cp["org"],
            "counterparty_has_photo": cp["has_photo"],
            "is_blocked": c.is_blocked,
            "blocked_by": c.blocked_by,
            "is_reported": c.is_reported,
            "unread_count": unread,
            "last_message": last_msg.body[:140] if last_msg else None,
            "last_message_at": last_msg.created_at.isoformat() if last_msg and last_msg.created_at else None,
            "last_message_sender_is_mine": (last_msg.sender_id == user.id) if last_msg else False,
            "updated_at": c.updated_at.isoformat() if c.updated_at else None,
        })
    return {"conversations": results}


@router.get("/conversations/{conv_id}/counterparty-photo")
def get_conversation_counterparty_photo(
    conv_id: str,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    conv = _check_conv_access(db, conv_id, user)
    if user.id not in {conv.founder_id, conv.investor_id}:
        raise HTTPException(status_code=403, detail="Only thread participants can view participant avatars.")
    cp = _counterparty_summary(db, conv, user)
    storage_key = cp["contact"].get("profile_photo_storage_key")
    if not storage_key:
        raise HTTPException(status_code=404, detail="Profile photo not found")
    try:
        file_path = resolve_upload_path(storage_key)
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Profile photo unavailable") from error
    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Profile photo unavailable")
    media_type = cp["contact"].get("profile_photo_content_type") or "application/octet-stream"
    return FileResponse(file_path, media_type=media_type, filename="participant-photo")


def _check_conv_access(db: Session, conv_id: str, user: User) -> Conversation:
    conv = db.get(Conversation, conv_id)
    if conv is None:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    is_participant = user.id in {conv.founder_id, conv.investor_id}
    is_support_reported = user.role in {"support", "admin", "reviewer"} and conv.is_reported
    if not (is_participant or is_support_reported):
        raise HTTPException(status_code=403, detail="Not authorized to access this conversation.")
    return conv


@router.get("/conversations/{conv_id}/messages")
def get_messages(
    conv_id: str,
    limit: int = Query(default=100, ge=1, le=200),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    conv = _check_conv_access(db, conv_id, user)
    cp_name = _counterparty_summary(db, conv, user)["name"] if user.id in {conv.founder_id, conv.investor_id} else "Participant"
    msgs = db.scalars(
        select(Message)
        .where(Message.conversation_id == conv.id)
        .order_by(Message.created_at.asc())
        .limit(limit)
    ).all()
    return {
        "conversation_id": conv.id,
        "is_blocked": conv.is_blocked,
        "messages": [
            {
                "id": m.id,
                "sender_id": m.sender_id,
                "is_mine": m.sender_id == user.id,
                "sender_name": "You" if m.sender_id == user.id else cp_name,
                "body": m.body,
                "created_at": m.created_at.isoformat() if m.created_at else None,
                "read_at": m.read_at.isoformat() if m.read_at else None,
            }
            for m in msgs
        ],
    }


@router.post("/conversations/{conv_id}/messages", status_code=status.HTTP_201_CREATED)
def send_message(
    conv_id: str,
    payload: dict,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    rate_limiter.check(f"msg:{user.id}", limit=30, window_seconds=60)
    conv = _check_conv_access(db, conv_id, user)
    if user.id not in {conv.founder_id, conv.investor_id}:
        raise HTTPException(status_code=403, detail="Only thread participants can send messages.")
    if conv.is_blocked:
        raise HTTPException(status_code=403, detail="This conversation has been blocked.")
    body = str(payload.get("body") or "").strip()
    if not body:
        raise HTTPException(status_code=422, detail="Message body cannot be empty.")
    if len(body) > MAX_MESSAGE_LENGTH:
        raise HTTPException(status_code=422, detail=f"Message exceeds maximum length of {MAX_MESSAGE_LENGTH} characters.")

    msg = Message(conversation_id=conv.id, sender_id=user.id, body=body)
    conv.updated_at = datetime.now(timezone.utc)
    db.add(msg)
    db.commit()
    db.refresh(msg)

    recipient_id = conv.investor_id if user.id == conv.founder_id else conv.founder_id
    notify_user(
        db,
        recipient_id,
        title="New message",
        body=body[:140],
        category="matching",
        priority="normal",
        action_url=f"/investor/messages?conversation={conv.id}" if recipient_id == conv.investor_id else f"/founder/messages?conversation={conv.id}",
        event_key=f"msg:{msg.id}",
        commit=True,
    )
    return {
        "id": msg.id,
        "conversation_id": conv.id,
        "sender_id": msg.sender_id,
        "body": msg.body,
        "created_at": msg.created_at.isoformat() if msg.created_at else None,
    }


@router.post("/conversations/{conv_id}/read")
def mark_conversation_read(
    conv_id: str,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    conv = _check_conv_access(db, conv_id, user)
    now = datetime.now(timezone.utc)
    unread = db.scalars(
        select(Message).where(
            Message.conversation_id == conv.id,
            Message.sender_id != user.id,
            Message.read_at.is_(None),
        )
    ).all()
    for m in unread:
        m.read_at = now
    db.commit()
    return {"conversation_id": conv.id, "marked_read": len(unread)}


@router.post("/conversations/{conv_id}/block")
def block_conversation(
    conv_id: str,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    conv = _check_conv_access(db, conv_id, user)
    conv.is_blocked = True
    conv.blocked_by = user.id
    db.commit()
    return {"conversation_id": conv.id, "is_blocked": True}


@router.post("/conversations/{conv_id}/report")
def report_conversation(
    conv_id: str,
    payload: dict,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    conv = _check_conv_access(db, conv_id, user)
    conv.is_reported = True
    conv.report_reason = str(payload.get("reason") or "Reported by participant")[:500]
    db.commit()
    return {"conversation_id": conv.id, "is_reported": True}
