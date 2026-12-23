"""Cached live foreign-exchange rate lookup (INR base) and INR display/conversion helpers."""

from __future__ import annotations

import re
import time
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

import httpx

from app.core.config import settings

_FX_CACHE: dict[str, Any] = {"expires_at": 0.0, "payload": None}
_RAW_TICKET_RE = re.compile(
    r"^\s*([0-9]+(?:\.[0-9]+)?)\s*[-–]\s*([0-9]+(?:\.[0-9]+)?)\s*(?:INR)?\s*$",
    re.IGNORECASE,
)


def _trim_num(val: Decimal) -> str:
    text = f"{val:.2f}".rstrip("0").rstrip(".")
    return text or "0"


def format_inr_compact(amount: Decimal | int | float | str | None) -> str | None:
    """Format canonical INR values in Indian notation (e.g., ₹50 lakh, ₹10 crore, ₹25,000)."""
    if amount is None:
        return None
    try:
        dec = Decimal(str(amount))
    except (InvalidOperation, ValueError):
        return None
    sign = "-" if dec < 0 else ""
    abs_val = abs(dec)
    if abs_val >= Decimal("10000000"):
        return f"{sign}₹{_trim_num(abs_val / Decimal('10000000'))} crore"
    if abs_val >= Decimal("100000"):
        return f"{sign}₹{_trim_num(abs_val / Decimal('100000'))} lakh"
    if abs_val == abs_val.to_integral_value():
        return f"{sign}₹{int(abs_val):,}"
    return f"{sign}₹{abs_val:,.2f}"


def format_ticket_range_inr(
    ticket_min: Decimal | int | float | str | None,
    ticket_max: Decimal | int | float | str | None,
) -> str | None:
    low = format_inr_compact(ticket_min)
    high = format_inr_compact(ticket_max)
    if low and high:
        return f"{low} – {high}"
    if low:
        return f"{low}+"
    if high:
        return f"Up to {high}"
    return None


def normalize_raw_ticket_range(raw: str | None) -> str | None:
    """Prettify legacy stored '<min> - <max> INR' ticket strings without mutating records."""
    if not raw or not isinstance(raw, str):
        return raw
    match = _RAW_TICKET_RE.match(raw)
    if not match:
        return raw
    return format_ticket_range_inr(match.group(1), match.group(2)) or raw


def get_inr_fx_rates(force_refresh: bool = False) -> dict[str, Any]:
    now = time.monotonic()
    if not force_refresh and _FX_CACHE["payload"] is not None and now < _FX_CACHE["expires_at"]:
        return _FX_CACHE["payload"]

    url = (settings.fx_api_url or "https://api.frankfurter.app/latest").strip()
    try:
        with httpx.Client(timeout=5.0, follow_redirects=True) as client:
            resp = client.get(url, params={"from": "INR", "to": "USD,EUR,GBP"})
            resp.raise_for_status()
            data = resp.json()
        rates = data.get("rates") or {}
        if not rates:
            raise ValueError("Empty FX rates payload")
        payload = {
            "available": True,
            "base": "INR",
            "rates": {k.upper(): float(v) for k, v in rates.items()},
            "date": data.get("date"),
            "source": "Frankfurter (European Central Bank reference rates)",
            "fetched_at": datetime.now(timezone.utc).isoformat(),
        }
        _FX_CACHE["payload"] = payload
        _FX_CACHE["expires_at"] = now + 3600.0
        return payload
    except Exception as exc:
        return {
            "available": False,
            "base": "INR",
            "rates": {},
            "date": None,
            "source": "Frankfurter",
            "fetched_at": datetime.now(timezone.utc).isoformat(),
            "message": f"Live FX conversion unavailable ({type(exc).__name__}); displaying canonical INR amounts.",
        }


def convert_to_inr(
    amount: Decimal,
    currency_code: str,
    rates_payload: dict[str, Any] | None = None,
) -> tuple[Decimal, dict[str, Any] | None]:
    """Convert an amount in currency_code to canonical INR.

    Never silently treats USD/EUR/GBP or other foreign currencies as INR:
    raises ValueError if a live FX rate is unavailable.
    """
    code = (currency_code or "INR").strip().upper()
    if code == "INR":
        return amount.quantize(Decimal("0.01")), None
    fx = rates_payload if rates_payload is not None else get_inr_fx_rates()
    rate = (fx.get("rates") or {}).get(code)
    if not fx.get("available") or not rate or float(rate) <= 0:
        raise ValueError(
            f"Cannot normalize currency '{code}' to INR because live FX rates are unavailable. "
            "Provide INR amounts or retry when FX lookup is reachable."
        )
    inr_val = (amount / Decimal(str(rate))).quantize(Decimal("0.01"))
    return inr_val, {
        "fx_rate_inr_to_currency": float(rate),
        "fx_date": fx.get("date"),
        "fx_source": fx.get("source"),
    }
