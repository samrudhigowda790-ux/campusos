from io import BytesIO
import numpy as np
from PIL import Image

from app.services.image_validator_service import (
    validate_marketplace_image,
    verify_mandatory_three_views,
)


def _make_test_image(width: int = 640, height: int = 480, noise: bool = True, brightness: int = 128) -> bytes:
    if noise:
        rng = np.random.default_rng(42)
        arr = rng.integers(max(0, brightness - 50), min(255, brightness + 50), size=(height, width, 3), dtype=np.uint8)
    else:
        arr = np.full((height, width, 3), brightness, dtype=np.uint8)
    img = Image.fromarray(arr, mode="RGB")
    buf = BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def test_valid_sharp_image_passes():
    raw = _make_test_image(noise=True, brightness=130)
    res = validate_marketplace_image(raw)
    assert res.passed is True
    assert res.issues == []


def test_dark_blurry_image_fails():
    raw = _make_test_image(noise=False, brightness=10)
    res = validate_marketplace_image(raw)
    assert res.passed is False
    assert len(res.issues) >= 2


def test_duplicate_image_hash_detected():
    raw = _make_test_image(noise=True, brightness=130)
    first = validate_marketplace_image(raw)
    second = validate_marketplace_image(raw, existing_hashes={first.sha256_hash})
    assert second.passed is False
    assert any("duplicate" in issue.lower() for issue in second.issues)


def test_mandatory_three_views_check():
    assert verify_mandatory_three_views(["front", "back", "side"]) == []
    assert verify_mandatory_three_views(["front", "side"]) == ["back"]
