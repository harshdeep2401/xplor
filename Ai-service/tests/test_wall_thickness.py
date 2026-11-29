"""Wall classes and even thickness (app/services/wall_thickness.py)."""

import numpy as np
import pytest

from app.services import wall_thickness as wt
from app.services.vectorize import BACKGROUND, ROOM, WALL, vectorize
from app.services.wall_cleanup import CleanupConfig
from tests.test_vectorize import two_room_plan


def test_outside_is_background_reachable_from_the_border():
    mask = np.zeros((50, 50), np.uint8)
    mask[10:40, 10:40] = WALL
    mask[15:35, 15:35] = BACKGROUND  # enclosed: not outside
    outside = wt.outside_of(mask, BACKGROUND)
    assert outside[0, 0] and outside[45, 45]
    assert not outside[25, 25] and not outside[12, 12]


def test_a_wall_facing_outside_and_one_inside():
    mask = np.full((100, 100), ROOM, np.uint8)
    mask[:, :20] = BACKGROUND  # the world left of x = 20
    outside = wt.outside_of(mask, BACKGROUND)
    pos = [[25.0, 10.0], [25.0, 90.0], [60.0, 10.0], [60.0, 90.0]]
    config = CleanupConfig()
    assert wt.faces_outside(pos, (0, 1), 10, outside, config)  # outside starts 5 px past its left face
    assert not wt.faces_outside(pos, (2, 3), 10, outside, config)
    assert not wt.faces_outside([[5.0, 5.0], [5.0, 5.0]], (0, 1), 10, outside, config)  # no length
    # Probes off the image count as outside.
    assert wt.faces_outside([[1.0, 10.0], [1.0, 90.0]], (0, 1), 4, np.zeros((100, 100), bool), config)


def test_thick_group_needs_two_distinct_thicknesses():
    lengths = np.ones(6)
    split = wt.thick_group(np.array([10.0, 10, 11, 25, 26, 25]), lengths, ratio=1.3)
    assert split.tolist() == [False, False, False, True, True, True]
    assert not wt.thick_group(np.array([10.0, 11, 10, 12]), np.ones(4), ratio=1.3).any()
    assert wt.thick_group(np.zeros(0), np.zeros(0), ratio=1.3).size == 0


def test_classify_exterior_by_either_signal():
    mask = np.full((100, 200), ROOM, np.uint8)
    mask[:, :20] = BACKGROUND
    outside = wt.outside_of(mask, BACKGROUND)
    pos = [[25.0, 10.0], [25.0, 90.0], [100.0, 10.0], [100.0, 90.0], [150.0, 10.0], [150.0, 90.0]]
    segs = [(0, 1), (2, 3), (4, 5)]
    # Faces outside (thin); inside but thick; inside and thin.
    assert wt.classify_exterior(pos, segs, [10.0, 26.0, 10.0], outside) == [True, True, False]


def straight_line() -> tuple[list[list[float]], list[tuple[int, int]]]:
    """One wall line in three pieces (nodes shared) plus a perpendicular wall."""
    pos = [[0.0, 0.0], [100.0, 0.0], [200.0, 0.0], [300.0, 0.0], [100.0, 200.0]]
    return pos, [(0, 1), (1, 2), (2, 3), (1, 4)]


def test_even_thickness_per_line_and_class():
    pos, segs = straight_line()
    thick = [10.0, 30.0, 11.0, 9.0]
    ext = [False, False, False, False]
    run = wt.even_thickness(pos, segs, thick, ext, CleanupConfig(thickness_mode="run"))
    assert run[:3] == [11.0, 11.0, 11.0]  # the line's length-weighted median
    assert run[3] == 9.0  # the perpendicular wall is its own line
    # A piece of another class on the same line keeps its own value.
    mixed = wt.even_thickness(pos, segs, thick, [True, False, False, False], CleanupConfig(thickness_mode="run"))
    assert mixed[0] == 10.0 and mixed[1] == mixed[2]
    whole = wt.even_thickness(pos, segs, thick, [True, False, False, False], CleanupConfig(thickness_mode="class"))
    assert whole[0] == 10.0 and whole[1] == whole[2] == whole[3]
    assert wt.even_thickness(pos, segs, thick, ext, CleanupConfig(thickness_mode="segment")) == thick
    assert wt.even_thickness(pos, [], [], [], CleanupConfig(thickness_mode="run")) == []


def test_vectorize_classes_the_outer_walls_exterior():
    # Only the facing-outside signal: this synthetic plan's thicknesses come
    # out 7-11 px, which the thick-group signal would split.
    result = vectorize(two_room_plan(), config=CleanupConfig(exterior_thick_ratio=10))
    outer = [w for w in result.walls if w.startX != 200 or w.endX != 200]
    divider = [w for w in result.walls if abs(w.startX - 200) <= 3 and abs(w.endX - 200) <= 3]
    assert divider and all(w.exterior is False for w in divider)
    assert all(w.exterior for w in outer if w not in divider)


def test_weighted_median():
    assert wt._weighted_median([1.0, 5.0, 9.0], [1.0, 1.0, 10.0]) == pytest.approx(9.0)
