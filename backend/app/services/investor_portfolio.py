"""Ownership-scoped calculations for investor transactions and reported valuations."""

from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from typing import Iterable


def calculate_irr(cash_flows: Iterable[tuple[datetime, float]]) -> float | None:
    flows = [
        (date if date.tzinfo is not None else date.replace(tzinfo=timezone.utc), float(amount))
        for date, amount in cash_flows
    ]
    flows.sort(key=lambda item: item[0])
    if not flows or not any(value < 0 for _, value in flows) or not any(value > 0 for _, value in flows):
        return None
    start = flows[0][0]
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)

    def npv(rate: float) -> float:
        result = 0.0
        for date, amount in flows:
            if date.tzinfo is None:
                date = date.replace(tzinfo=timezone.utc)
            years = (date - start).total_seconds() / (365.25 * 24 * 60 * 60)
            result += amount / ((1 + rate) ** years)
        return result

    low, high = -0.9999, 100.0
    low_value, high_value = npv(low), npv(high)
    if low_value == 0:
        return round(low, 6)
    if high_value == 0:
        return round(high, 6)
    if low_value * high_value > 0:
        return None
    for _ in range(120):
        middle = (low + high) / 2
        middle_value = npv(middle)
        if abs(middle_value) < 1e-7:
            return round(middle, 6)
        if low_value * middle_value <= 0:
            high, high_value = middle, middle_value
        else:
            low, low_value = middle, middle_value
    return round((low + high) / 2, 6)


def summarize_portfolio(transactions, valuations, startups, pipeline, watchlist) -> dict:
    """Return INR-denominated metrics; incomplete valuation coverage stays unavailable."""
    investments = [item for item in transactions if item.transaction_type in {"investment", "follow_on"}]
    realizations = [item for item in transactions if item.transaction_type == "realization"]
    total_invested = sum((Decimal(item.amount) for item in investments), Decimal("0"))
    realized_proceeds = sum((Decimal(item.amount) for item in realizations), Decimal("0"))
    realized_cost_basis = sum((Decimal(item.cost_basis or 0) for item in realizations), Decimal("0"))
    open_cost_basis = max(total_invested - realized_cost_basis, Decimal("0"))

    latest_by_startup = {}
    for valuation in sorted(valuations, key=lambda item: item.valued_at):
        latest_by_startup[valuation.startup_id] = valuation
    capital_by_startup = defaultdict(Decimal)
    realized_basis_by_startup = defaultdict(Decimal)
    for item in investments:
        capital_by_startup[item.startup_id] += Decimal(item.amount)
    for item in realizations:
        realized_basis_by_startup[item.startup_id] += Decimal(item.cost_basis or 0)
    active_startup_ids = {
        startup_id for startup_id, amount in capital_by_startup.items()
        if amount - realized_basis_by_startup[startup_id] > Decimal("0.005")
    }
    valuation_complete = active_startup_ids.issubset(latest_by_startup)
    current_value = (
        sum((Decimal(latest_by_startup[startup_id].value) for startup_id in active_startup_ids), Decimal("0"))
        if valuation_complete else None
    )
    cashflows = [(item.transacted_at, -Decimal(item.amount)) for item in investments]
    cashflows.extend((item.transacted_at, Decimal(item.amount)) for item in realizations)
    if valuation_complete and current_value is not None and current_value > 0:
        cashflows.append((datetime.now(timezone.utc), float(current_value)))
    irr = calculate_irr(cashflows)
    gross_value = current_value + realized_proceeds if current_value is not None else None

    sector_value = defaultdict(Decimal)
    for startup_id in active_startup_ids:
        valuation = latest_by_startup.get(startup_id)
        startup = startups.get(startup_id)
        if valuation and startup:
            sector_value[startup.subsector or "Unspecified"] += Decimal(valuation.value)
    allocation_total = sum(sector_value.values(), Decimal("0"))
    allocation = [
        {"sector": sector, "value": round(value, 2), "percent": round(value / allocation_total * 100, 2)}
        for sector, value in sorted(sector_value.items(), key=lambda pair: pair[1], reverse=True)
    ] if allocation_total else []

    stage_counts = {stage: 0 for stage in ("sourced", "under_review", "due_diligence", "term_sheet", "invested", "passed")}
    for deal in pipeline:
        stage_counts[deal.stage] = stage_counts.get(deal.stage, 0) + 1
    holdings = []
    for startup_id, invested in capital_by_startup.items():
        remaining_basis = invested - realized_basis_by_startup[startup_id]
        if remaining_basis <= Decimal("0.005"):
            continue
        valuation = latest_by_startup.get(startup_id)
        startup = startups.get(startup_id)
        holdings.append({
            "startup_id": startup_id,
            "startup_name": startup.name if startup else "Private startup",
            "subsector": startup.subsector if startup else None,
            "stage": startup.stage if startup else None,
            "amount_invested": round(invested, 2),
            "remaining_cost_basis": round(remaining_basis, 2),
            "current_valuation": round(valuation.value, 2) if valuation else None,
            "valuation_status": valuation.verification_status if valuation else "unavailable",
        })
    return {
        "currency": "INR",
        "total_invested": round(total_invested, 2) if investments else None,
        "realized_proceeds": round(realized_proceeds, 2) if realizations else None,
        "realized_returns": round(realized_proceeds - realized_cost_basis, 2) if realizations else None,
        "unrealized_returns": round(current_value - open_cost_basis, 2) if current_value is not None and active_startup_ids else None,
        "current_valuation": round(current_value, 2) if current_value is not None and active_startup_ids else None,
        "portfolio_value": round(gross_value, 2) if gross_value is not None and (investments or realizations) else None,
        "moic": round(gross_value / total_invested, 4) if gross_value is not None and total_invested else None,
        "irr": irr,
        "active_investments": len(active_startup_ids),
        "portfolio_companies": len(capital_by_startup),
        "pipeline": stage_counts,
        "watchlist_count": len(watchlist),
        "allocation": allocation,
        "holdings": holdings,
        "valuation_complete": valuation_complete,
        "unverified_valuation_count": sum(1 for item in latest_by_startup.values() if item.verification_status != "verified"),
    }
