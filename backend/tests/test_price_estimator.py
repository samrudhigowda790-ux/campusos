from app.services.price_estimator_service import (
    ComparableItem,
    PriceEstimationInput,
    calculate_fair_price,
)


def test_tier1_completed_comps():
    res = calculate_fair_price(
        PriceEstimationInput(
            category="Calculators",
            brand="Casio",
            model="fx-991EX",
            original_purchase_price=1500,
            usage_months=10,
            functional_condition="like_new",
            cosmetic_condition="mint",
            completed_comps=[
                ComparableItem(price=900, source_type="completed", condition_grade="good"),
                ComparableItem(price=1000, source_type="completed", condition_grade="like_new"),
                ComparableItem(price=1100, source_type="completed", condition_grade="like_new"),
                ComparableItem(price=950, source_type="completed", condition_grade="good"),
            ],
        )
    )
    assert res.tier_used == "completed_comps"
    assert res.confidence == "High"
    assert res.suggested_mid is not None and 850 <= res.suggested_mid <= 1050


def test_tier2_active_comps_labeled_as_asking_prices():
    res = calculate_fair_price(
        PriceEstimationInput(
            category="Textbooks",
            brand="Pearson",
            model="CLRS",
            original_purchase_price=None,
            usage_months=12,
            functional_condition="good",
            cosmetic_condition="minor_wear",
            active_comps=[
                ComparableItem(price=600, source_type="active", condition_grade="good"),
                ComparableItem(price=700, source_type="active", condition_grade="good"),
            ],
        )
    )
    assert res.tier_used == "active_comps"
    assert "asking prices" in res.evidence_summary.lower()
    assert res.suggested_mid is not None


def test_tier3_invoice_fallback_with_damage_and_warranty():
    res = calculate_fair_price(
        PriceEstimationInput(
            category="Permitted electronics",
            brand="Logitech",
            model="MX Master 3",
            original_purchase_price=8000,
            usage_months=12,
            functional_condition="good",
            cosmetic_condition="visible_wear",
            has_visible_damage=True,
            has_active_warranty=False,
        )
    )
    assert res.tier_used == "invoice_fallback"
    assert res.suggested_mid is not None
    assert res.suggested_mid < 8000


def test_tier4_insufficient_evidence():
    res = calculate_fair_price(
        PriceEstimationInput(
            category="Accessories",
            brand=None,
            model=None,
            original_purchase_price=None,
            usage_months=None,
            functional_condition="good",
            cosmetic_condition="mint",
        )
    )
    assert res.tier_used == "insufficient_evidence"
    assert res.suggested_mid is None
    assert res.confidence == "Low"
