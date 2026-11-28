"""
How a detection is scored against a labelled plan (eval/evaluate.py). Pure
functions on the detection-v1 output, so they are unit-tested on synthetic
plans (tests/test_eval_metrics.py) and mean the same in every run.

Ground truth is a mask of class ids (vectorize.BACKGROUND, WALL, DOOR, WINDOW,
ROOM), as in the CubiCasa5K-derived training data.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

import cv2
import numpy as np
import numpy.typing as npt

from app.schemas import Door, Wall, Window

Array = npt.NDArray[Any]

# Walls count as found if they are within this many pixels of a true wall.
TOLERANCE_PX = 3
# Ground-truth opening blobs smaller than this (px) are labelling noise.
MIN_OPENING_AREA_PX = 4


@dataclass(frozen=True)
class Scores:
    precision: float
    recall: float

    @property
    def f1(self) -> float:
        return f1(self.precision, self.recall)


def f1(precision: float, recall: float) -> float:
    return 0.0 if precision + recall == 0 else 2 * precision * recall / (precision + recall)


def draw_walls(walls: Sequence[Wall], shape: tuple[int, ...]) -> Array:
    """The walls as a 0/1 mask of `shape`: each wall is the rectangle along its
    centre line, exactly its thickness wide (a pixel is in when its centre is),
    with nothing past its ends. (cv2.line would draw every wall 2 px thicker,
    with round caps, which biases IoU against thin walls.) Areas are exact for
    horizontal and vertical walls and within ~1% at most angles; at exactly
    45 degrees pixel centres line up with the edges and the area comes out
    ~6% large."""
    height, width = shape[:2]
    drawn = np.zeros((height, width), np.uint8)
    for w in walls:
        x1, y1, x2, y2, half = w.startX, w.startY, w.endX, w.endY, w.thickness / 2
        length = float(np.hypot(x2 - x1, y2 - y1))
        if length == 0:
            continue
        left = max(0, int(np.floor(min(x1, x2) - half)))
        right = min(width, int(np.ceil(max(x1, x2) + half)) + 1)
        top = max(0, int(np.floor(min(y1, y2) - half)))
        bottom = min(height, int(np.ceil(max(y1, y2) + half)) + 1)
        if left >= right or top >= bottom:
            continue
        ys, xs = np.mgrid[top:bottom, left:right]
        along = ((xs - x1) * (x2 - x1) + (ys - y1) * (y2 - y1)) / length
        across = np.abs((xs - x1) * (y2 - y1) - (ys - y1) * (x2 - x1)) / length
        inside = (along >= 0) & (along < length) & (across < half)
        drawn[top:bottom, left:right] |= inside.astype(np.uint8)
    return drawn


def wall_scores(walls: Sequence[Wall], structure: Array) -> Scores:
    """Pixel precision/recall of drawn walls against the true structure
    (wall + door + window pixels), each side allowed TOLERANCE_PX of slack."""
    drawn = draw_walls(walls, structure.shape)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * TOLERANCE_PX + 1,) * 2)
    truth_near = cv2.dilate(structure, kernel)
    drawn_near = cv2.dilate(drawn, kernel)
    precision = (drawn & truth_near).sum() / max(1, drawn.sum())
    recall = (structure & drawn_near).sum() / max(1, structure.sum())
    return Scores(float(precision), float(recall))


def wall_iou(walls: Sequence[Wall], structure: Array) -> float:
    """Intersection over union of drawn walls and the true structure, no
    slack: also punishes walls drawn too thick or too thin."""
    drawn = draw_walls(walls, structure.shape).astype(bool)
    truth = structure.astype(bool)
    union = (drawn | truth).sum()
    return 1.0 if union == 0 else float((drawn & truth).sum() / union)


def true_openings(gt: Array, cls: int) -> list[tuple[float, float, float]]:
    """(cx, cy, length) per ground-truth blob of class `cls`."""
    n, _, stats, centroids = cv2.connectedComponentsWithStats((gt == cls).astype(np.uint8), connectivity=8)
    out = []
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] < MIN_OPENING_AREA_PX:
            continue
        length = max(stats[i, cv2.CC_STAT_WIDTH], stats[i, cv2.CC_STAT_HEIGHT])
        out.append((float(centroids[i][0]), float(centroids[i][1]), float(length)))
    return out


def opening_matches(detected: Sequence[Door | Window], truth: Sequence[tuple[float, float, float]]) -> int:
    """Greedy one-to-one matching of detected centres to true blobs: a hit is
    a centre within half the true opening's length (at least 10 px)."""
    used: set[int] = set()
    hits = 0
    for d in detected:
        best, best_dist = None, None
        for j, (tx, ty, length) in enumerate(truth):
            if j in used:
                continue
            dist = float(np.hypot(d.x - tx, d.y - ty))
            if dist <= max(10.0, length / 2) and (best_dist is None or dist < best_dist):
                best, best_dist = j, dist
        if best is not None:
            used.add(best)
            hits += 1
    return hits


def match_scores(hits: int, n_detected: int, n_true: int) -> Scores:
    """Precision/recall from matches. Nothing to find and nothing found is perfect."""
    precision = hits / n_detected if n_detected else (1.0 if n_true == 0 else 0.0)
    recall = hits / n_true if n_true else 1.0
    return Scores(precision, recall)


def count_error(n_detected: int, n_true: int) -> float:
    """|detected - true| / true: 0 is the right number, 0.5 is half off.
    With nothing true, any detection counts as one whole error each."""
    return abs(n_detected - n_true) / n_true if n_true else float(n_detected)
