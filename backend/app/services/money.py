"""Exact unit conversion for FinForge monetary API values. Database amounts are INR."""

from decimal import Decimal, InvalidOperation

UNIT_MULTIPLIERS = {
    "INR": Decimal("1"),
    "INR_THOUSAND": Decimal("1000"),
    "INR_LAKH": Decimal("100000"),
    "INR_CRORE": Decimal("10000000"),
}


def to_inr(value, unit: str) -> Decimal | None:
    if value is None:
        return None
    if unit not in UNIT_MULTIPLIERS:
        raise ValueError("Unsupported monetary unit")
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, ValueError) as error:
        raise ValueError("Amount must be a valid decimal number") from error
    if not amount.is_finite() or amount < 0:
        raise ValueError("Amount must be a finite non-negative value")
    canonical = amount * UNIT_MULTIPLIERS[unit]
    if canonical > Decimal("999999999999999999.99"):
        raise ValueError("Amount exceeds the supported INR range")
    return canonical
