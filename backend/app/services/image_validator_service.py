import hashlib
from dataclasses import dataclass
from io import BytesIO
import numpy as np
from PIL import Image, UnidentifiedImageError

ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}
MIN_WIDTH = 320
MIN_HEIGHT = 240
MIN_BLUR_VARIANCE = 35.0
MIN_BRIGHTNESS = 30.0
MAX_BRIGHTNESS = 240.0


@dataclass
class ImageValidationResult:
    passed: bool
    sha256_hash: str
    width: int
    height: int
    blur_score: float
    brightness_score: float
    issues: list[str]


def _laplacian_variance(gray_array: np.ndarray) -> float:
    """Compute discrete 2D Laplacian variance as a fast, deterministic blur metric."""
    if gray_array.shape[0] < 3 or gray_array.shape[1] < 3:
        return 0.0
    center = gray_array[1:-1, 1:-1]
    lap = (
        gray_array[:-2, 1:-1]
        + gray_array[2:, 1:-1]
        + gray_array[1:-1, :-2]
        + gray_array[1:-1, 2:]
        - 4.0 * center
    )
    return float(np.var(lap))


def validate_marketplace_image(
    image_bytes: bytes,
    existing_hashes: set[str] | None = None,
    max_size_mb: int = 10,
) -> ImageValidationResult:
    """Validate image format, resolution, blur, lighting, and duplicate hash."""
    if not image_bytes:
        raise ValueError("Image file is empty.")
    if len(image_bytes) > max_size_mb * 1024 * 1024:
        raise ValueError(f"Image exceeds maximum size of {max_size_mb} MB.")

    sha256 = hashlib.sha256(image_bytes).hexdigest()
    issues: list[str] = []

    if existing_hashes and sha256 in existing_hashes:
        issues.append("Duplicate photograph detected. Please upload a distinct view.")

    try:
        img = Image.open(BytesIO(image_bytes))
        img.verify()
        img = Image.open(BytesIO(image_bytes))
    except (UnidentifiedImageError, Exception) as exc:
        raise ValueError("Invalid or corrupted image file.") from exc

    if img.format not in ALLOWED_IMAGE_FORMATS:
        raise ValueError("Unsupported image format. Use JPEG, PNG, or WEBP.")

    width, height = img.size
    if width < MIN_WIDTH or height < MIN_HEIGHT:
        issues.append(f"Image resolution too low ({width}x{height}). Minimum is {MIN_WIDTH}x{MIN_HEIGHT}.")

    gray = np.asarray(img.convert("L"), dtype=np.float32)
    brightness = float(np.mean(gray))
    blur_score = _laplacian_variance(gray)

    if brightness < MIN_BRIGHTNESS:
        issues.append("Image is too dark (poor lighting). Please retake in brighter light.")
    elif brightness > MAX_BRIGHTNESS:
        issues.append("Image is overexposed. Please reduce glare.")

    if blur_score < MIN_BLUR_VARIANCE:
        issues.append("Image appears blurry. Please hold the camera steady and refocus.")

    return ImageValidationResult(
        passed=len(issues) == 0,
        sha256_hash=sha256,
        width=width,
        height=height,
        blur_score=round(blur_score, 2),
        brightness_score=round(brightness, 2),
        issues=issues,
    )


def verify_mandatory_three_views(view_types: list[str]) -> list[str]:
    """Ensure front, back, and side views are all present."""
    required = {"front", "back", "side"}
    present = set(view_types)
    missing = sorted(required - present)
    return missing
