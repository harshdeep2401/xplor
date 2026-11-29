"""
Clean-up of the traced wall graph (vectorize.py) before it becomes walls.

The skeleton of a wall mask is not a floor plan yet: it has short spurs at
thick corners, 45-degree cuts across corners and junctions, walls split into
several pieces, specks, lines a few degrees off. Each rule here is one pure
function on the graph, applied by `clean_walls` in a fixed order. Every
threshold is in `CleanupConfig`, in units of the plan's median wall thickness
(so the same numbers work for small scans and large images) unless named in
degrees; the defaults are measured with eval/evaluate.py (tuned on the val
split, reported on test; docs/plans/continue-p1.md).

The graph: `pos` holds node positions [x, y] (mutable: rules move nodes) and
`segs` the segments as pairs of node indices. Segments that meet share a node,
so moving a node keeps walls joined.
"""

import math
from dataclasses import dataclass

# Node positions [x, y] and segments between two node indices.
Pos = list[list[float]]
Seg = tuple[int, int]


@dataclass(frozen=True)
class CleanupConfig:
    # Spurs: a piece with a free end, attached to a junction, shorter than this
    # (x thickness) is a skeleton artefact at a thick corner.
    spur_len: float = 1.5
    # Fragments: a piece with two free ends shorter than this (x thickness).
    min_isolated_len: float = 3.0
    # Adjacent pieces closer than this to parallel (degrees) become one.
    collinear_deg: float = 5.0
    # Pieces within this of horizontal / vertical (degrees) are made exactly so.
    axis_snap_deg: float = 8.0
    # A plan is "Manhattan" (walls at 0 / 90 degrees) when at least this share
    # of its wall length is within axis_snap_deg of an axis; the rules that
    # assume it (chamfers) are skipped otherwise.
    manhattan_share: float = 0.6
    # Chamfers: in a Manhattan plan, a diagonal piece shorter than this (x
    # thickness) is the skeleton cutting a corner or junction; 0 = off.
    # 2 (P1.2a, val 400): runs within 15% of the true count 46% -> 59% of
    # plans, plans at 2x 11 -> 4, rooms closed unchanged; 3 and 4 found a
    # little more but closed fewer rooms.
    chamfer_len: float = 2.0
    # Wall classes and thickness (wall_thickness.py). A piece is exterior when
    # at least exterior_hits of its probes, exterior_probe x its thickness (+ 2
    # px) from its centre line on either side, land outside the plan, or when
    # it is in the thick group of a plan whose two thickness groups differ by
    # at least exterior_thick_ratio. (The measured thickness runs short of the
    # drawn one, so a probe at half the thickness can still be on the wall.)
    exterior_probe: float = 1.25
    exterior_hits: int = 3
    exterior_thick_ratio: float = 1.5
    # P1.2b, val 400: 91.8% of the matched wall length classed as labelled (1.0 / 1.3: ~88% on val 100).
    # "segment" (each piece as measured), "run" (one thickness per wall line
    # and class) or "class" (one thickness per class for the whole plan).
    # "run" (P1.2b, val 400): spread along a line 0.151 -> 0.071, wall F1 -0.001;
    # "class" cost 0.012 wall F1 on val 100.
    thickness_mode: str = "run"


DEFAULT_CONFIG = CleanupConfig()


def clean_walls(pos: Pos, segs: list[Seg], thickness: float, config: CleanupConfig = DEFAULT_CONFIG) -> list[Seg]:
    """All rules in order. Moves nodes in `pos`; returns the kept segments."""
    segs = prune(pos, segs, spur_len=config.spur_len * thickness, min_isolated_len=config.min_isolated_len * thickness)
    if config.chamfer_len > 0 and is_manhattan(pos, segs, config.axis_snap_deg, config.manhattan_share):
        segs = collapse_chamfers(pos, segs, config.chamfer_len * thickness, config.axis_snap_deg)
    segs = merge_collinear(pos, segs, config.collinear_deg)
    snap_to_axes(pos, segs, config.axis_snap_deg)
    extend_free_ends(pos, segs, thickness / 2)
    return segs


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def length(pos: Pos, seg: Seg) -> float:
    (x1, y1), (x2, y2) = pos[seg[0]], pos[seg[1]]
    return math.hypot(x2 - x1, y2 - y1)


def direction(pos: Pos, seg: Seg) -> float:
    """Undirected angle in degrees, [0, 180)."""
    (x1, y1), (x2, y2) = pos[seg[0]], pos[seg[1]]
    return math.degrees(math.atan2(y2 - y1, x2 - x1)) % 180.0


def degrees(segs: list[Seg]) -> dict[int, int]:
    deg: dict[int, int] = {}
    for a, b in segs:
        deg[a] = deg.get(a, 0) + 1
        deg[b] = deg.get(b, 0) + 1
    return deg


def axis(pos: Pos, seg: Seg, snap_deg: float) -> str | None:
    angle = direction(pos, seg)
    if min(angle, 180.0 - angle) <= snap_deg:
        return "h"
    if abs(angle - 90.0) <= snap_deg:
        return "v"
    return None


def find_root(parent: dict[int, int], n: int) -> int:
    """Union-find root of node n (with path halving)."""
    while parent.setdefault(n, n) != n:
        parent[n] = parent[parent[n]]
        n = parent[n]
    return n


# ---------------------------------------------------------------------------
# Rules
# ---------------------------------------------------------------------------


def prune(pos: Pos, segs: list[Seg], spur_len: float, min_isolated_len: float) -> list[Seg]:
    """Drop short spurs off junctions, then short isolated fragments."""
    for _ in range(2):
        deg = degrees(segs)
        kept: list[Seg] = []
        for seg in segs:
            da, db = deg[seg[0]], deg[seg[1]]
            seg_len = length(pos, seg)
            is_spur = min(da, db) == 1 and max(da, db) >= 3 and seg_len < spur_len
            is_fragment = da == 1 and db == 1 and seg_len < min_isolated_len
            if not (is_spur or is_fragment):
                kept.append(seg)
        if len(kept) == len(segs):
            break
        segs = kept
    return segs


def is_manhattan(pos: Pos, segs: list[Seg], snap_deg: float, share: float) -> bool:
    """Most of the wall length runs horizontally or vertically."""
    total = sum(length(pos, s) for s in segs)
    on_axis = sum(length(pos, s) for s in segs if axis(pos, s, snap_deg))
    return total > 0 and on_axis >= share * total


def _intersection(pos: Pos, s: Seg, t: Seg) -> tuple[float, float] | None:
    """Where the infinite lines through s and t cross (None if ~parallel)."""
    (x1, y1), (x2, y2) = pos[s[0]], pos[s[1]]
    (x3, y3), (x4, y4) = pos[t[0]], pos[t[1]]
    rx, ry, sx, sy = x2 - x1, y2 - y1, x4 - x3, y4 - y3
    cross = rx * sy - ry * sx
    norm = math.hypot(rx, ry) * math.hypot(sx, sy)
    if norm == 0 or abs(cross) / norm < math.sin(math.radians(20)):
        return None
    u = ((x3 - x1) * sy - (y3 - y1) * sx) / cross
    return x1 + u * rx, y1 + u * ry


def collapse_chamfers(pos: Pos, segs: list[Seg], max_len: float, snap_deg: float) -> list[Seg]:
    """Remove short diagonal pieces from a Manhattan plan.

    - With a free end, it is dropped when its other end is a junction (a spur);
      when it only continues one wall's end it stays, since the server's weld
      (weldWalls) may need it to close a corner the model left open.
    - Where a real (longer) diagonal wall meets either end, it is left alone.
    - When walls of the SAME direction meet it at both ends, it joins two
      parallel lines (a jog, a small step in a wall line): it is squared (both
      ends moved to their mean across the step), so each wall keeps its own
      line. Merging its nodes would fuse the two lines and axis snapping would
      then move both off their true position.
    - Otherwise, where the lines of an axis-aligned wall at each end cross
      near by (an L corner or a T), its two nodes become one at that crossing,
      so those walls meet square.
    - Anything else is left as it is."""
    skip: set[Seg] = set()
    changed = True
    while changed:
        changed = False
        deg = degrees(segs)
        for k, seg in enumerate(segs):
            if seg in skip or axis(pos, seg, snap_deg) or length(pos, seg) >= max_len:
                continue
            a, b = seg
            if deg[a] == 1 or deg[b] == 1:
                if max(deg[a], deg[b]) >= 3:  # a spur off a junction
                    segs = segs[:k] + segs[k + 1 :]
                    changed = True
                    break
                # It continues one wall's end: the server's weld may still use it
                # to close a corner the model left open.
                skip.add(seg)
                continue
            # A real diagonal wall (not itself a chamfer) at either end: moving
            # these nodes would turn it, and could tip it into axis snapping.
            if any(
                s != seg and (a in s or b in s) and not axis(pos, s, snap_deg) and length(pos, s) >= max_len
                for s in segs
            ):
                skip.add(seg)
                continue
            at_a = [s for s in segs if s != seg and a in s and axis(pos, s, snap_deg)]
            at_b = [s for s in segs if s != seg and b in s and axis(pos, s, snap_deg)]
            kinds_a = {axis(pos, s, snap_deg) for s in at_a}
            kinds_b = {axis(pos, s, snap_deg) for s in at_b}
            shared = [(kind, coord) for kind, coord in (("h", 0), ("v", 1)) if kind in kinds_a and kind in kinds_b]
            if shared:
                # Walls of the same direction at both ends: two parallel lines (a
                # jog). Square the step: between horizontal walls make it vertical
                # (same x at both ends), between vertical walls the same in y.
                # With both kinds at both ends, square it the way that moves the
                # nodes least (a 22 x 2 px step becomes horizontal, keeping two
                # offset vertical walls apart).
                _, coord = min(shared, key=lambda kc: abs(pos[a][kc[1]] - pos[b][kc[1]]))
                pos[a][coord] = pos[b][coord] = (pos[a][coord] + pos[b][coord]) / 2
                changed = True
                break
            target = None
            for s in at_a:
                for t in at_b:
                    x = _intersection(pos, s, t)
                    if x and math.dist(x, pos[a]) <= max_len and math.dist(x, pos[b]) <= max_len:
                        target = x
                        break
                if target:
                    break
            if target is None:
                skip.add(seg)
                continue
            pos[a] = [target[0], target[1]]
            merged = [(a if u == b else u, a if v == b else v) for u, v in segs[:k] + segs[k + 1 :]]
            # Merging can make two segments identical or zero-length: keep one of each.
            seen: set[tuple[int, int]] = set()
            segs = []
            for u, v in merged:
                key = (min(u, v), max(u, v))
                if u != v and key not in seen:
                    seen.add(key)
                    segs.append((u, v))
            changed = True
            break
    return segs


def merge_collinear(pos: Pos, segs: list[Seg], collinear_deg: float) -> list[Seg]:
    """Join two segments that meet end to end (at a node with nothing else
    attached) and point the same way."""
    segs = list(segs)
    changed = True
    while changed:
        changed = False
        incident: dict[int, list[int]] = {}
        for i, (a, b) in enumerate(segs):
            incident.setdefault(a, []).append(i)
            incident.setdefault(b, []).append(i)
        for node, idx in incident.items():
            if len(idx) != 2:
                continue
            i, j = idx
            if i == j:
                continue
            diff = abs(direction(pos, segs[i]) - direction(pos, segs[j]))
            if min(diff, 180.0 - diff) >= collinear_deg:
                continue
            far_i = segs[i][0] if segs[i][1] == node else segs[i][1]
            far_j = segs[j][0] if segs[j][1] == node else segs[j][1]
            if far_i == far_j:
                continue
            segs = [s for k, s in enumerate(segs) if k not in (i, j)] + [(far_i, far_j)]
            changed = True
            break
    return segs


def snap_to_axes(pos: Pos, segs: list[Seg], snap_deg: float) -> None:
    """Make near-horizontal/vertical segments exact by moving the nodes, so
    walls that share a node still share it afterwards.

    Horizontal segments joined through shared nodes form one wall line (e.g.
    the two halves of a wall split by a T-junction); every node on that line
    gets the line's mean y. Same for vertical lines and x."""
    for kind, coord in (("h", 1), ("v", 0)):
        parent: dict[int, int] = {}
        for a, b in segs:
            if axis(pos, (a, b), snap_deg) == kind:
                parent[find_root(parent, a)] = find_root(parent, b)

        lines: dict[int, list[int]] = {}
        for n in parent:
            lines.setdefault(find_root(parent, n), []).append(n)
        for members in lines.values():
            value = sum(pos[n][coord] for n in members) / len(members)
            for n in members:
                pos[n][coord] = value


def extend_free_ends(pos: Pos, segs: list[Seg], amount: float) -> None:
    """The skeleton stops about half a wall thickness short of a wall's free
    end; push free ends out by that much."""
    deg = degrees(segs)
    for a, b in segs:
        for end, other in ((a, b), (b, a)):
            if deg[end] != 1:
                continue
            dx, dy = pos[end][0] - pos[other][0], pos[end][1] - pos[other][1]
            seg_len = math.hypot(dx, dy)
            if seg_len > 0:
                pos[end][0] += dx / seg_len * amount
                pos[end][1] += dy / seg_len * amount
