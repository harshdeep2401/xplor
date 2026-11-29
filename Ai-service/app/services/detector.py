"""
Detector entry point: image bytes -> (detection-v1 result, metadata).

DETECTOR picks the implementation (app/config.py):
  - "unet": the trained segmenter (segmenter.py) + mask vectorization
    (vectorize.py). The default.
  - "opencv": the classical heuristic (opencv_detecter.py), for comparison.

Callers (the router) check ready() first and turn ModelUnavailable into
HTTP 503; there is deliberately no automatic fallback between detectors.
"""

import time
from typing import Any, cast

import cv2
import numpy as np
import numpy.typing as npt

from app.config import settings
from app.schemas import DetectionMetadata, DetectionResult
from app.services import activity, opencv_detecter

if settings.detector == "unet":
    # Only imported when used, so DETECTOR=opencv starts without loading torch.
    from app.services import segmenter, vectorize, wall_cleanup


def startup() -> None:
    if settings.detector == "unet":
        segmenter.load()


def status() -> tuple[bool, str | None, str | None]:
    """(ready, device, error)"""
    if settings.detector == "opencv":
        return True, "cpu", None
    return segmenter.status()


def decode_image(image_bytes: bytes) -> npt.NDArray[np.uint8]:
    """Bytes -> BGR uint8 image, or ValueError for anything unusable."""
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    raw = cv2.imdecode(arr, cv2.IMREAD_UNCHANGED)
    if raw is None:
        raise ValueError("Could not decode image — unsupported or corrupt file")
    if raw.shape[0] * raw.shape[1] > settings.max_image_pixels:
        raise ValueError(
            f"Image is {raw.shape[1]}x{raw.shape[0]} pixels; the limit is {settings.max_image_pixels:,} pixels"
        )

    if raw.ndim == 3 and raw.shape[2] == 4:
        # Transparent PNG: put it on white. IMREAD_COLOR would drop the alpha
        # channel and leave transparent areas black, which the model (trained
        # on white paper) reads as something other than background.
        rgb = raw[..., :3].astype(np.float32)
        alpha = raw[..., 3:4].astype(np.float32) / 255.0
        on_white: npt.NDArray[np.uint8] = (rgb * alpha + 255.0 * (1.0 - alpha)).astype(np.uint8)
        return on_white

    # IMREAD_COLOR also applies EXIF orientation, so phone photos come out
    # the same way up as the browser shows them in the editor's trace layer.
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Could not decode image — unsupported or corrupt file")
    # IMREAD_COLOR always gives 8-bit BGR.
    return cast(npt.NDArray[np.uint8], img)


def describe() -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    """(gpu, model) details for GET /status."""
    if settings.detector == "opencv":
        return None, None
    return segmenter.describe()


def detect(image_bytes: bytes) -> tuple[DetectionResult, DetectionMetadata]:
    img = decode_image(image_bytes)
    result = opencv_detecter.detect(img) if settings.detector == "opencv" else _detect_unet(img)
    activity.record(result[1].processingTimeMs)
    return result


def _detect_unet(
    img: npt.NDArray[np.uint8], cleanup: "wall_cleanup.CleanupConfig | None" = None
) -> tuple[DetectionResult, DetectionMetadata]:
    """`cleanup`: other wall clean-up thresholds (the eval); None = the defaults."""
    start = time.monotonic()
    model = segmenter.get()  # raises ModelUnavailable

    height, width = img.shape[:2]
    # Vectorize at the image's own size, capped for very large images.
    factor = min(1.0, settings.max_vectorize_side / max(height, width))
    out_size = (max(1, round(height * factor)), max(1, round(width * factor)))

    mask = model.predict(img, out_size)
    inference_ms = int((time.monotonic() - start) * 1000)
    result = vectorize.vectorize(mask, scale=1.0 / factor, config=cleanup or wall_cleanup.DEFAULT_CONFIG)

    elapsed_ms = int((time.monotonic() - start) * 1000)
    metadata = DetectionMetadata(
        method=segmenter.METHOD,
        imageWidth=width,
        imageHeight=height,
        processingTimeMs=elapsed_ms,
        wallCount=len(result.walls),
        roomCount=len(result.rooms),
        notes=(
            f"MiT-B3 U-Net segmentation on {model.device.type} ({inference_ms} ms) + "
            f"mask vectorization; {len(result.doors)} doors, {len(result.windows)} windows."
        ),
    )
    return result, metadata
