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


# ---------------------------------------------------------------------------
# Against the VECTOR truth (eval/truth.py): walls as centre lines, runs,
# thickness; what the import stores (server/scripts/evalImport.ts).
# ---------------------------------------------------------------------------

# A wall segment: (x1, y1, x2, y2, thickness), image px.
Segment = tuple[float, float, float, float, float]

# Two pieces belong to one RUN (one straight wall line, however many pieces it
# was cut into) when they point the same way within RUN_ANGLE_DEG, lie on the
# same line (within half the thicker one + 1 px), and touch or leave a gap no
# longer than the thicker one's thickness.
RUN_ANGLE_DEG = 5.0
# A centre line matches a true one within this angle, and within half the true
# thickness (at least TOLERANCE_PX) of it.
CENTRELINE_ANGLE_DEG = 15.0
# Centre lines are compared at points this far apart.
SAMPLE_PX = 2.0
# A detected room is the true one when they overlap at least this much (IoU).
ROOM_IOU = 0.5


def _angle(s: Segment) -> float:
    """Undirected direction in degrees, [0, 180)."""
    return float(np.degrees(np.arctan2(s[3] - s[1], s[2] - s[0])) % 180.0)


def _angle_diff(a: float, b: float) -> float:
    d = abs(a - b) % 180.0
    return min(d, 180.0 - d)


def _length(s: Segment) -> float:
    return float(np.hypot(s[2] - s[0], s[3] - s[1]))


def _same_run(a: Segment, b: Segment) -> bool:
    if _angle_diff(_angle(a), _angle(b)) >= RUN_ANGLE_DEG:
        return False
    ref, other = (a, b) if _length(a) >= _length(b) else (b, a)
    length = _length(ref)
    if length == 0:
        return False
    ux, uy = (ref[2] - ref[0]) / length, (ref[3] - ref[1]) / length
    tol = max(a[4], b[4]) / 2 + 1
    along = []
    for px, py in ((other[0], other[1]), (other[2], other[3])):
        dx, dy = px - ref[0], py - ref[1]
        if abs(dx * uy - dy * ux) > tol:
            return False
        along.append(dx * ux + dy * uy)
    gap = max(0.0, min(along) - length, 0.0 - max(along))
    return gap <= max(a[4], b[4])


def wall_runs(segments: Sequence[Segment]) -> list[list[int]]:
    """Group pieces into runs (indices into `segments`), longest run first."""
    parent = list(range(len(segments)))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i in range(len(segments)):
        for j in range(i + 1, len(segments)):
            if _same_run(segments[i], segments[j]):
                parent[find(i)] = find(j)
    runs: dict[int, list[int]] = {}
    for i in range(len(segments)):
        runs.setdefault(find(i), []).append(i)
    return sorted(runs.values(), key=lambda r: -sum(_length(segments[i]) for i in r))


def thickness_spread(segments: Sequence[Segment]) -> float:
    """How unevenly thick the pieces of one wall line are: per run of two or
    more pieces, the length-weighted mean |thickness - run mean| / run mean,
    then averaged over those runs by length. 0 = every line one thickness.
    NaN when no run has two pieces."""
    values, weights = [], []
    for run in wall_runs(segments):
        if len(run) < 2:
            continue
        lengths = np.array([_length(segments[i]) for i in run])
        thick = np.array([segments[i][4] for i in run])
        if lengths.sum() == 0:
            continue
        mean = float(np.average(thick, weights=lengths))
        values.append(float(np.average(np.abs(thick - mean), weights=lengths)) / mean if mean else 0.0)
        weights.append(float(lengths.sum()))
    return float(np.average(values, weights=weights)) if values else float("nan")


def _samples(segments: Sequence[Segment]) -> tuple[Array, Array, Array]:
    """Points every SAMPLE_PX along each segment: (points N x 2, angle N,
    thickness N)."""
    points, angles, thick = [], [], []
    for s in segments:
        n = max(1, int(_length(s) // SAMPLE_PX))
        t = (np.arange(n) + 0.5) / n
        points.append(np.column_stack((s[0] + (s[2] - s[0]) * t, s[1] + (s[3] - s[1]) * t)))
        angles.append(np.full(n, _angle(s)))
        thick.append(np.full(n, s[4]))
    if not points:
        return np.zeros((0, 2)), np.zeros(0), np.zeros(0)
    return np.vstack(points), np.concatenate(angles), np.concatenate(thick)


def _nearest(points: Array, angles: Array, segments: Sequence[Segment]) -> tuple[Array, Array]:
    """For each point: the distance to the nearest segment pointing the same
    way (within CENTRELINE_ANGLE_DEG; inf if none) and that segment's index."""
    if len(points) == 0 or not segments:
        return np.full(len(points), np.inf), np.full(len(points), -1)
    seg = np.array(segments, dtype=float)
    a, b = seg[:, 0:2], seg[:, 2:4]
    ab = b - a
    denom = np.maximum((ab**2).sum(axis=1), 1e-12)
    ap = points[:, None, :] - a[None, :, :]
    t = np.clip((ap * ab[None]).sum(axis=2) / denom[None], 0.0, 1.0)
    closest = a[None] + t[..., None] * ab[None]
    dist = np.hypot(*(points[:, None, :] - closest).transpose(2, 0, 1))
    seg_angles = np.array([_angle(s) for s in segments])
    diff = np.abs(angles[:, None] - seg_angles[None]) % 180.0
    dist[np.minimum(diff, 180.0 - diff) > CENTRELINE_ANGLE_DEG] = np.inf
    best = dist.argmin(axis=1)
    return dist[np.arange(len(points)), best], best


@dataclass(frozen=True)
class CentreLines:
    precision: float  # share of the detected centre-line length lying on a true wall
    recall: float  # share of the true centre-line length a detected wall covers
    thickness_error: float  # length-weighted mean |t - true t| / true t over matched length (NaN if none)

    @property
    def f1(self) -> float:
        return f1(self.precision, self.recall)


def centre_line_scores(
    detected: Sequence[Segment], truth: Sequence[Segment], rough: Sequence[bool] | None = None
) -> CentreLines:
    """Compare centre lines: a point of one counts when a wall of the other,
    pointing the same way, passes within half the TRUE thickness (at least
    TOLERANCE_PX). `rough[i]`: truth[i]'s thickness is unreliable (irregular
    polygon), so it is left out of the thickness error."""
    rough = list(rough) if rough is not None else [False] * len(truth)
    true_thick = np.array([s[4] for s in truth])

    d_points, d_angles, d_thick = _samples(detected)
    dist, idx = _nearest(d_points, d_angles, truth)
    reach = np.maximum(TOLERANCE_PX, true_thick[idx] / 2) if len(truth) else np.zeros(len(d_points))
    hit = dist <= reach
    precision = float(hit.mean()) if len(d_points) else (1.0 if not truth else 0.0)

    t_points, t_angles, t_thick = _samples(truth)
    t_dist, _ = _nearest(t_points, t_angles, detected)
    covered = t_dist <= np.maximum(TOLERANCE_PX, t_thick / 2)
    recall = float(covered.mean()) if len(t_points) else 1.0

    usable = hit & ~np.array(rough, dtype=bool)[idx] if len(truth) else hit
    thickness_error = (
        float(np.mean(np.abs(d_thick[usable] - true_thick[idx[usable]]) / true_thick[idx[usable]]))
        if usable.any()
        else float("nan")
    )
    return CentreLines(precision, recall, thickness_error)


def opening_width_error(
    detected: Sequence[tuple[float, float, float]], truth: Sequence[tuple[float, float, float]]
) -> float:
    """Mean |width - true width| / true width over openings matched as in
    `opening_matches` ((x, y, width) both sides). NaN when none match."""
    used: set[int] = set()
    errors = []
    for x, y, width in detected:
        best, best_dist = None, None
        for j, (tx, ty, length) in enumerate(truth):
            if j in used:
                continue
            dist = float(np.hypot(x - tx, y - ty))
            if dist <= max(10.0, length / 2) and (best_dist is None or dist < best_dist):
                best, best_dist = j, dist
        if best is not None:
            used.add(best)
            errors.append(abs(width - truth[best][2]) / truth[best][2])
    return float(np.mean(errors)) if errors else float("nan")


def room_matches(
    detected: Sequence[Sequence[tuple[float, float]]],
    truth: Sequence[Sequence[tuple[float, float]]],
    shape: tuple[int, ...],
) -> dict[int, int]:
    """{true room index: detected room index} for pairs overlapping at least
    ROOM_IOU (each true room takes its best detected room)."""

    def raster(polygons: Sequence[Sequence[tuple[float, float]]]) -> list[Array]:
        masks = []
        for poly in polygons:
            m = np.zeros(shape[:2], np.uint8)
            if len(poly) >= 3:
                cv2.fillPoly(m, [np.round(np.array(poly)).astype(np.int32)], (1,))
            masks.append(m.astype(bool))
        return masks

    det_masks, true_masks = raster(detected), raster(truth)
    matches: dict[int, int] = {}
    for i, t in enumerate(true_masks):
        best, best_iou = -1, ROOM_IOU
        for j, d in enumerate(det_masks):
            union = (t | d).sum()
            iou = (t & d).sum() / union if union else 0.0
            if iou >= best_iou:
                best, best_iou = j, float(iou)
        if best >= 0:
            matches[i] = best
    return matches


def exterior_accuracy(
    detected: Sequence[Segment], flags: Sequence[bool | None], truth: Sequence[Segment], truth_exterior: Sequence[bool]
) -> float:
    """Share of the matched detected wall length whose exterior / interior
    class is the true one. Each detected wall takes the class of the true
    wall most of its centre line lies on (as in centre_line_scores). NaN when
    the detector doesn't classify (a flag is None) or nothing matches."""
    if not detected or not truth or any(f is None for f in flags):
        return float("nan")
    right = total = 0.0
    true_thick = np.array([s[4] for s in truth])
    for seg, flag in zip(detected, flags, strict=True):
        points, angles, _ = _samples([seg])
        dist, idx = _nearest(points, angles, truth)
        hit = dist <= np.maximum(TOLERANCE_PX, true_thick[idx] / 2)
        if not hit.any():
            continue
        cls = truth_exterior[int(np.bincount(idx[hit]).argmax())]
        total += _length(seg)
        right += _length(seg) * (flag == cls)
    return right / total if total else float("nan")
