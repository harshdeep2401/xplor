"""
The labelled plans' VECTOR ground truth (eval/evaluate.py): every true wall as
a centre line with its thickness and whether it is an exterior wall, every
door and window, and every room with its name.

Each plan folder's `meta.json` holds the CubiCasa5K polygons in the FULL image's
pixels. The image the eval scores (`img_c.png`) was cut from it and shrunk
(D:/TrainXPLOR/xplor.py, `export_one`): crop to the labelled content plus a
4% margin (`content_crop` on `mask.png`), then resize so the long side is at
most 1024 px. `load_truth` replays that to bring the polygons onto `img_c.png`.
"""

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import numpy.typing as npt
from PIL import Image

Array = npt.NDArray[Any]
Ring = list[tuple[float, float]]

# Must match xplor.py's preprocessing.
CROP_PAD = 0.04
MAX_SIDE = 1024


@dataclass(frozen=True)
class TrueWall:
    x1: float
    y1: float
    x2: float
    y2: float
    thickness: float
    exterior: bool
    # The polygon fills less than IRREGULAR_FILL of its bounding rectangle
    # (an L- or T-shaped piece): its centre line and thickness are rough.
    irregular: bool


@dataclass(frozen=True)
class TrueOpening:
    kind: str  # "door" | "window"
    x: float
    y: float
    width: float


@dataclass(frozen=True)
class TrueRoom:
    name: str
    points: list[tuple[float, float]]


@dataclass
class Truth:
    walls: list[TrueWall] = field(default_factory=list)
    openings: list[TrueOpening] = field(default_factory=list)
    rooms: list[TrueRoom] = field(default_factory=list)


IRREGULAR_FILL = 0.75
# Labels narrower than this (after the resize) are degenerate and skipped.
MIN_SIZE_PX = 0.5


def polygons(wkt: str) -> list[Ring]:
    """The outer ring of each polygon in a WKT POLYGON / MULTIPOLYGON (holes
    are dropped: wall, door and window polygons have none worth keeping)."""
    body = wkt[wkt.index("(") :]
    rings: list[Ring] = []
    depth = 0
    # The polygon depth: 1 for POLYGON ((ring)), 2 for MULTIPOLYGON (((ring))).
    ring_depth = 3 if wkt.lstrip().upper().startswith("MULTIPOLYGON") else 2
    first_in_polygon = True
    start = 0
    for i, ch in enumerate(body):
        if ch == "(":
            depth += 1
            if depth == ring_depth:
                start = i + 1
            elif depth == ring_depth - 1:
                first_in_polygon = True
        elif ch == ")":
            if depth == ring_depth:
                if first_in_polygon:
                    pts = [tuple(float(v) for v in p.split()[:2]) for p in body[start:i].split(",") if p.strip()]
                    rings.append([(p[0], p[1]) for p in pts])
                first_in_polygon = False
            depth -= 1
    return rings


def content_crop(mask: Array, pad: float = CROP_PAD) -> tuple[int, int, int, int]:
    """(y0, y1, x0, x1): xplor.py's crop of the labelled content."""
    ys, xs = np.where(mask > 0)
    h, w = mask.shape[:2]
    p = int(pad * max(h, w))
    return max(int(ys.min()) - p, 0), min(int(ys.max()) + p, h), max(int(xs.min()) - p, 0), min(int(xs.max()) + p, w)


def crop_transform(full_mask: Array) -> tuple[float, float, float, float]:
    """(x0, y0, sx, sy) for `to_crop`."""
    y0, y1, x0, x1 = content_crop(full_mask)
    h, w = y1 - y0, x1 - x0
    s = min(1.0, MAX_SIDE / max(h, w))
    nw, nh = (round(w * s), round(h * s)) if s < 1 else (w, h)
    return float(x0), float(y0), nw / w, nh / h


def to_crop(x: float, y: float, transform: tuple[float, float, float, float]) -> tuple[float, float]:
    """A full-image point on img_c. The half pixels: polygons were filled with
    pixel-centre coordinates before the resize (this lines the drawn walls up
    with mask_c.png best: IoU 0.970 against 0.960 without, on 15 plans)."""
    x0, y0, sx, sy = transform
    return (x - x0 - 0.5) * sx + 0.5, (y - y0 - 0.5) * sy + 0.5


def _rect(points: Array) -> tuple[float, float, float, float, float, float]:
    """(x1, y1, x2, y2, short side, fill): the long axis of the minimum-area
    rectangle and how much of that rectangle the polygon fills."""
    (cx, cy), (rw, rh), angle = cv2.minAreaRect(points.astype(np.float32))
    length, short = (rw, rh) if rw >= rh else (rh, rw)
    theta = np.deg2rad(angle if rw >= rh else angle + 90.0)
    dx, dy = np.cos(theta) * length / 2, np.sin(theta) * length / 2
    area = abs(cv2.contourArea(points.astype(np.float32)))
    fill = area / (length * short) if length * short > 0 else 0.0
    return float(cx - dx), float(cy - dy), float(cx + dx), float(cy + dy), float(short), float(fill)


def truth_from_meta(meta: dict[str, Any], transform: tuple[float, float, float, float]) -> Truth:
    truth = Truth()
    for item in meta["items"]:
        for ring in polygons(item["wkt"]):
            if len(ring) < 3:
                continue
            pts = np.array([to_crop(x, y, transform) for x, y in ring])
            cls = item["cls"]
            if cls == "room":
                truth.rooms.append(TrueRoom(item["sub"], [(float(x), float(y)) for x, y in pts]))
                continue
            x1, y1, x2, y2, short, fill = _rect(pts)
            if short < MIN_SIZE_PX:
                continue  # a degenerate label (a line or a point): no width to measure
            if cls == "wall":
                exterior = bool(re.search(r"\bexternal\b", item["sub"], re.IGNORECASE))
                truth.walls.append(TrueWall(x1, y1, x2, y2, short, exterior, fill < IRREGULAR_FILL))
            elif cls in ("door", "window"):
                width = float(np.hypot(x2 - x1, y2 - y1))
                truth.openings.append(TrueOpening(cls, (x1 + x2) / 2, (y1 + y2) / 2, width))
    return truth


def load_truth(plan_dir: Path) -> Truth:
    """The vector truth of one plan folder, in img_c.png pixels."""
    meta = json.loads((plan_dir / "meta.json").read_text(encoding="utf-8"))
    full_mask = np.array(Image.open(plan_dir / "mask.png"))
    return truth_from_meta(meta, crop_transform(full_mask))
