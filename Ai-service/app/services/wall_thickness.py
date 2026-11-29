"""
Wall classes and even thickness (vectorize.py, after the graph clean-up).

The thickness measured along each piece of a wall varies with the mask (a
window blob, a door, the model's ragged edges), so one straight wall comes out
5, 9 and 29 px thick in places. Here each wall piece is classed as exterior or
interior, and pieces of one wall line of the same class get one thickness.

Exterior, from two signals (P1.2b measured them on 100 val plans against the
labels' `External` tag, length-weighted: facing outside 79%, thickness 73%,
either 84%):
  - it faces OUTSIDE: probing a few pixels past either face along the wall
    reaches the background connected to the image border (balconies and
    terraces are labelled as rooms, so walls facing them are missed);
  - it is THICK for this plan: the plan's thicknesses split into two groups
    (length-weighted 2-means) that differ enough, and it is in the thick one.

Thresholds are in wall_cleanup.CleanupConfig with the other clean-up settings.
"""

from typing import Any

import cv2
import numpy as np
import numpy.typing as npt

from app.services.wall_cleanup import DEFAULT_CONFIG, CleanupConfig, Pos, Seg, direction, find_root, length

Array = npt.NDArray[Any]

# Along each piece, the outside probe looks at this many points per side.
PROBE_POINTS = 8
# Iterations of the two-group split (it settles in a few).
SPLIT_ITERATIONS = 10


def outside_of(mask: Array, background: int) -> Array:
    """True where a pixel is background connected to the image border (the
    world outside the plan); background enclosed by the plan is not outside."""
    h, w = mask.shape[:2]
    padded = np.pad((mask != background).astype(np.uint8), 1)
    cv2.floodFill(padded, np.zeros((h + 4, w + 4), np.uint8), (0, 0), (2,))
    outside: Array = padded[1:-1, 1:-1] == 2
    return outside


def faces_outside(pos: Pos, seg: Seg, thickness: float, outside: Array, config: CleanupConfig) -> bool:
    """At least `exterior_hits` probes, just past either face of the piece,
    land outside (or off the image)."""
    (x1, y1), (x2, y2) = pos[seg[0]], pos[seg[1]]
    dx, dy = x2 - x1, y2 - y1
    norm = float(np.hypot(dx, dy))
    if norm == 0:
        return False
    nx, ny = -dy / norm, dx / norm
    reach = thickness * config.exterior_probe + 2
    h, w = outside.shape
    hits = 0
    for t in np.linspace(0.15, 0.85, PROBE_POINTS):
        cx, cy = x1 + dx * t, y1 + dy * t
        for side in (1, -1):
            px, py = int(round(cx + side * nx * reach)), int(round(cy + side * ny * reach))
            if not (0 <= px < w and 0 <= py < h) or outside[py, px]:
                hits += 1
    return hits >= config.exterior_hits


def thick_group(thickness: Array, lengths: Array, ratio: float) -> Array:
    """True for pieces in the thicker of two thickness groups (length-weighted
    2-means), when the groups differ by at least `ratio`; else all False."""
    if len(thickness) == 0:
        return np.zeros(0, bool)
    lo, hi = float(np.percentile(thickness, 20)), float(np.percentile(thickness, 80))
    for _ in range(SPLIT_ITERATIONS):
        cut = (lo + hi) / 2
        thin, thick = thickness <= cut, thickness > cut
        if thin.any():
            lo = float(np.average(thickness[thin], weights=lengths[thin]))
        if thick.any():
            hi = float(np.average(thickness[thick], weights=lengths[thick]))
    if hi < ratio * lo:
        return np.zeros(len(thickness), bool)
    result: Array = thickness > (lo + hi) / 2
    return result


def classify_exterior(
    pos: Pos, segs: list[Seg], thickness: list[float], outside: Array, config: CleanupConfig = DEFAULT_CONFIG
) -> list[bool]:
    """Exterior = faces outside, or thick for this plan."""
    lengths = np.array([max(length(pos, s), 1e-9) for s in segs])
    thick = thick_group(np.array(thickness, dtype=float), lengths, config.exterior_thick_ratio)
    return [bool(thick[i]) or faces_outside(pos, s, thickness[i], outside, config) for i, s in enumerate(segs)]


def _weighted_median(values: list[float], weights: list[float]) -> float:
    order = np.argsort(values)
    v, w = np.array(values)[order], np.array(weights)[order]
    return float(v[np.searchsorted(np.cumsum(w), w.sum() / 2)])


def even_thickness(
    pos: Pos, segs: list[Seg], thickness: list[float], exterior: list[bool], config: CleanupConfig = DEFAULT_CONFIG
) -> list[float]:
    """Thickness per piece after evening out (config.thickness_mode):
    "segment" as measured; "run": pieces of one wall line (sharing a node,
    pointing the same way within collinear_deg) of the same class get the
    line's length-weighted median; "class": every piece of a class gets the
    plan's length-weighted median for that class."""
    if config.thickness_mode == "segment" or not segs:
        return list(thickness)
    lengths = [max(length(pos, s), 1e-9) for s in segs]
    if config.thickness_mode == "class":
        out = list(thickness)
        for cls in (True, False):
            idx = [i for i in range(len(segs)) if exterior[i] == cls]
            if idx:
                value = _weighted_median([thickness[i] for i in idx], [lengths[i] for i in idx])
                for i in idx:
                    out[i] = value
        return out

    # "run": union pieces that share a node, point the same way, same class.
    parent: dict[int, int] = {}
    at_node: dict[int, list[int]] = {}
    for i, (a, b) in enumerate(segs):
        at_node.setdefault(a, []).append(i)
        at_node.setdefault(b, []).append(i)
    for pieces in at_node.values():
        for x in range(len(pieces)):
            for y in range(x + 1, len(pieces)):
                i, j = pieces[x], pieces[y]
                diff = abs(direction(pos, segs[i]) - direction(pos, segs[j]))
                if min(diff, 180.0 - diff) < config.collinear_deg and exterior[i] == exterior[j]:
                    parent[find_root(parent, i)] = find_root(parent, j)
    groups: dict[int, list[int]] = {}
    for i in range(len(segs)):
        groups.setdefault(find_root(parent, i), []).append(i)
    out = list(thickness)
    for idx in groups.values():
        value = _weighted_median([thickness[i] for i in idx], [lengths[i] for i in idx])
        for i in idx:
            out[i] = value
    return out
