from dataclasses import dataclass
from statistics import median


@dataclass
class ComparableItem:
    price: float
    source_type: str  # 'completed' | 'active'
    condition_grade: str


@dataclass
class PriceEstimationInput:
    category: str
    brand: str | None
    model: str | None
    original_purchase_price: float | None
    usage_months: int | None
    functional_condition: str  # like_new, good, fair, needs_repair
    cosmetic_condition: str    # mint, minor_wear, visible_wear, damaged
    has_visible_damage: bool = False
    has_repairs: bool = False
    missing_accessories: bool = False
    has_active_warranty: bool = False
    completed_comps: list[ComparableItem] | None = None
    active_comps: list[ComparableItem] | None = None


@dataclass
class PriceEstimationResult:
    tier_used: str  # completed_comps | active_comps | invoice_fallback | insufficient_evidence
    suggested_min: float | None
    suggested_max: float | None
    suggested_mid: float | None
    confidence: str  # High | Medium | Low
    factors: list[str]
    evidence_summary: str
    limitations: str


CATEGORY_ANNUAL_DEPRECIATION = {
    "Textbooks": 0.25,
    "Study materials": 0.30,
    "Calculators": 0.18,
    "Permitted electronics": 0.28,
    "Accessories": 0.30,
    "Approved academic equipment": 0.22,
}

FUNCTIONAL_MULTIPLIER = {
    "like_new": 1.00,
    "good": 0.88,
    "fair": 0.72,
    "needs_repair": 0.45,
}

COSMETIC_MULTIPLIER = {
    "mint": 1.00,
    "minor_wear": 0.94,
    "visible_wear": 0.84,
    "damaged": 0.70,
}


def calculate_fair_price(data: PriceEstimationInput) -> PriceEstimationResult:
    """
    Deterministic 4-tier fair price estimation engine:
    1. Reliable comparable completed transactions.
    2. Comparable active listings (labeled clearly as asking prices).
    3. Invoice-based fallback with category depreciation and condition rules.
    4. Insufficient evidence.
    """
    factors: list[str] = []

    def _condition_adjustment() -> float:
        mult = 1.0
        func_m = FUNCTIONAL_MULTIPLIER.get(data.functional_condition, 0.85)
        cosm_m = COSMETIC_MULTIPLIER.get(data.cosmetic_condition, 0.90)
        mult *= (0.65 * func_m + 0.35 * cosm_m)
        factors.append(f"Functional condition: {data.functional_condition.replace('_', ' ')}")
        factors.append(f"Cosmetic condition: {data.cosmetic_condition.replace('_', ' ')}")

        if data.has_visible_damage:
            mult *= 0.90
            factors.append("Visible damage disclosed (-10%)")
        if data.has_repairs:
            mult *= 0.93
            factors.append("Prior repairs disclosed (-7%)")
        if data.missing_accessories:
            mult *= 0.92
            factors.append("Missing accessories (-8%)")
        if data.has_active_warranty:
            mult *= 1.06
            factors.append("Active warranty (+6%)")
        return max(0.20, min(1.05, mult))

    completed = data.completed_comps or []
    active = data.active_comps or []

    # Tier 1: Completed comparable transactions
    if len(completed) >= 2:
        base_mid = median([c.price for c in completed])
        adj = _condition_adjustment()
        mid = round(base_mid * adj, 2)
        low = round(mid * 0.90, 2)
        high = round(mid * 1.10, 2)
        return PriceEstimationResult(
            tier_used="completed_comps",
            suggested_min=low,
            suggested_max=high,
            suggested_mid=mid,
            confidence="High" if len(completed) >= 4 else "Medium",
            factors=factors,
            evidence_summary=f"Based on {len(completed)} comparable completed campus transactions.",
            limitations="Completed prices reflect historical transactions; individual condition details still apply.",
        )

    # Tier 2: Active comparable listings (asking prices)
    if len(active) >= 2:
        base_mid = median([c.price for c in active])
        adj = _condition_adjustment()
        # Asking prices typically negotiate ~5% lower
        mid = round(base_mid * 0.95 * adj, 2)
        low = round(mid * 0.88, 2)
        high = round(mid * 1.08, 2)
        return PriceEstimationResult(
            tier_used="active_comps",
            suggested_min=low,
            suggested_max=high,
            suggested_mid=mid,
            confidence="Medium",
            factors=factors + ["Adjusted -5% from active asking prices to reflect typical resale negotiation"],
            evidence_summary=f"Based on {len(active)} comparable active listings (asking prices, not completed sales).",
            limitations="Active listings represent seller asking prices rather than verified completed transactions.",
        )

    # Tier 3: Invoice-based fallback
    if data.original_purchase_price and data.original_purchase_price > 0:
        annual_dep = CATEGORY_ANNUAL_DEPRECIATION.get(data.category, 0.25)
        years = (data.usage_months or 12) / 12.0
        # Compound depreciation floored at 20% residual value
        dep_factor = max(0.20, (1.0 - annual_dep) ** years)
        adj = _condition_adjustment()
        mid = round(data.original_purchase_price * dep_factor * adj, 2)
        low = round(mid * 0.88, 2)
        high = round(mid * 1.12, 2)
        factors.insert(0, f"Original price: {data.original_purchase_price:.2f} with {int(annual_dep * 100)}%/yr category depreciation")
        if data.usage_months is not None:
            factors.insert(1, f"Usage duration: {data.usage_months} months")
        return PriceEstimationResult(
            tier_used="invoice_fallback",
            suggested_min=low,
            suggested_max=high,
            suggested_mid=mid,
            confidence="Medium" if data.usage_months is not None else "Low",
            factors=factors,
            evidence_summary="Calculated from original purchase price, category depreciation schedule, and disclosed condition.",
            limitations="No sufficient comparable marketplace transactions found; estimate relies on invoice depreciation model.",
        )

    # Tier 4: Insufficient evidence
    return PriceEstimationResult(
        tier_used="insufficient_evidence",
        suggested_min=None,
        suggested_max=None,
        suggested_mid=None,
        confidence="Low",
        factors=["Missing comparable listings and original purchase price"],
        evidence_summary="Insufficient evidence to compute a reliable fair price estimate.",
        limitations="Upload a private purchase invoice or provide original purchase price and usage duration for a fallback estimate.",
    )
