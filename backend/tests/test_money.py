from decimal import Decimal

import pytest

from app.services.money import to_inr


@pytest.mark.parametrize(("value", "unit", "expected"), [
    ("250", "INR", Decimal("250")),
    ("2.5", "INR_THOUSAND", Decimal("2500.0")),
    ("3.25", "INR_LAKH", Decimal("325000.00")),
    ("1.2", "INR_CRORE", Decimal("12000000.0")),
])
def test_normalizes_supported_units_to_inr(value, unit, expected):
    assert to_inr(value, unit) == expected


@pytest.mark.parametrize("value", ["-1", "NaN", "Infinity", "not money"])
def test_rejects_invalid_financial_values(value):
    with pytest.raises(ValueError):
        to_inr(value, "INR")


def test_rejects_unknown_monetary_unit():
    with pytest.raises(ValueError, match="Unsupported"):
        to_inr("10", "USD")
