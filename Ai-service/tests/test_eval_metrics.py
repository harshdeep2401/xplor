"""The evaluation metrics (eval/metrics.py) on hand-made plans: a perfect
detection scores 1, a known mistake scores what it should."""

import numpy as np
import pytest

from app.schemas import Door, Wall
from app.services.vectorize import DOOR, WALL, vectorize
from eval import metrics
from tests.test_vectorize import two_room_plan


def structure_of(mask: np.ndarray) -> np.ndarray:
    return np.isin(mask, (WALL, DOOR, 3)).astype(np.uint8)


def horizontal_wall_mask() -> np.ndarray:
    mask = np.zeros((100, 200), np.uint8)
    mask[45:56, 20:181] = WALL  # 11 px thick, x 20-180
    return mask


def test_f1_and_scores():
    assert metrics.f1(0, 0) == 0
    assert metrics.f1(1, 1) == 1
    assert metrics.Scores(0.5, 1.0).f1 == pytest.approx(2 / 3)


# Walls are drawn with a few pixels of cap past each end (cv2.line), so even a
# perfect wall loses ~1-3% precision at its ends.
CAPS = 0.035


def test_a_wall_drawn_where_it_is_scores_perfectly():
    structure = structure_of(horizontal_wall_mask())
    wall = Wall(id="w", startX=20, startY=50, endX=180, endY=50, thickness=11)
    scores = metrics.wall_scores([wall], structure)
    assert scores.precision == pytest.approx(1.0, abs=CAPS) and scores.recall == pytest.approx(1.0, abs=0.02)
    assert metrics.wall_iou([wall], structure) > 0.9


def test_a_missing_half_halves_recall_not_precision():
    structure = structure_of(horizontal_wall_mask())
    half = Wall(id="w", startX=20, startY=50, endX=100, endY=50, thickness=11)
    scores = metrics.wall_scores([half], structure)
    assert scores.precision == pytest.approx(1.0, abs=CAPS)
    assert 0.45 < scores.recall < 0.6


def test_a_wall_in_the_wrong_place_scores_nothing():
    structure = structure_of(horizontal_wall_mask())
    elsewhere = Wall(id="w", startX=20, startY=90, endX=180, endY=90, thickness=5)
    assert metrics.wall_scores([elsewhere], structure).precision == 0
    assert metrics.wall_iou([elsewhere], structure) == 0


def test_iou_punishes_walls_drawn_too_thick_where_the_tolerance_does_not():
    structure = structure_of(horizontal_wall_mask())
    thick = Wall(id="w", startX=20, startY=50, endX=180, endY=50, thickness=15)
    assert metrics.wall_scores([thick], structure).precision == pytest.approx(1.0, abs=CAPS)
    assert metrics.wall_iou([thick], structure) < 0.8


def test_iou_of_nothing_against_nothing_is_perfect():
    assert metrics.wall_iou([], np.zeros((10, 10), np.uint8)) == 1.0


def test_true_openings_find_each_blob_and_skip_specks():
    mask = two_room_plan()
    mask[5, 5] = DOOR  # a one-pixel speck: labelling noise
    openings = metrics.true_openings(mask, DOOR)
    assert len(openings) == 1
    cx, cy, length = openings[0]
    assert abs(cx - 200) < 2 and abs(cy - 150) < 2 and length == 40


def test_openings_match_one_to_one_within_half_their_length():
    truth = [(100.0, 100.0, 40.0), (300.0, 100.0, 40.0)]
    near = Door(id="a", x=110, y=100)  # 10 px off: a hit
    duplicate = Door(id="b", x=105, y=100)  # also near the first one: already taken
    far = Door(id="c", x=200, y=100)  # 100 px from both: a miss
    assert metrics.opening_matches([near, duplicate, far], truth) == 1
    assert metrics.opening_matches([], truth) == 0


def test_match_scores_edge_cases():
    assert metrics.match_scores(2, 4, 2) == metrics.Scores(0.5, 1.0)
    assert metrics.match_scores(0, 0, 0) == metrics.Scores(1.0, 1.0)  # nothing to find, nothing found
    assert metrics.match_scores(0, 0, 3) == metrics.Scores(0.0, 0.0)
    assert metrics.match_scores(0, 2, 0) == metrics.Scores(0.0, 1.0)


def test_count_error():
    assert metrics.count_error(10, 10) == 0
    assert metrics.count_error(5, 10) == 0.5
    assert metrics.count_error(15, 10) == 0.5
    assert metrics.count_error(0, 0) == 0
    assert metrics.count_error(2, 0) == 2


def test_the_oracle_scores_near_perfect_on_a_clean_plan():
    """Vectorizing the ground truth itself: the vectorizer's own upper bound."""
    mask = two_room_plan()
    result = vectorize(mask)
    structure = structure_of(mask)
    assert metrics.wall_scores(result.walls, structure).f1 > 0.95
    doors = metrics.true_openings(mask, DOOR)
    assert metrics.opening_matches(result.doors, doors) == len(doors)


# --- against the vector truth (P1) ------------------------------------------


def test_pieces_of_one_line_make_one_run():
    pieces = [
        (0, 0, 100, 0, 10),  # a wall cut at a T-junction...
        (100, 0, 200, 0, 12),  # ...continues the same way
        (208, 1, 300, 1, 10),  # after a gap shorter than its thickness, 1 px off the line
        (100, 0, 100, 150, 10),  # the stem of the T: another direction
        (0, 60, 200, 60, 10),  # parallel, but another line
        (330, 0, 400, 0, 10),  # same line, but a gap of 30 px: another wall
    ]
    runs = metrics.wall_runs(pieces)
    assert sorted(sorted(r) for r in runs) == [[0, 1, 2], [3], [4], [5]]
    assert metrics.wall_runs([]) == []


def test_runs_need_the_same_direction():
    assert len(metrics.wall_runs([(0, 0, 100, 0, 10), (100, 0, 200, 20, 10)])) == 2  # ~11 degrees
    assert len(metrics.wall_runs([(0, 0, 0, 0, 10), (0, 0, 0, 0, 10)])) == 2  # degenerate


def test_thickness_spread():
    even = [(0, 0, 100, 0, 10), (100, 0, 200, 0, 10)]
    assert metrics.thickness_spread(even) == 0
    uneven = [(0, 0, 100, 0, 10), (100, 0, 200, 0, 30)]  # mean 20, each 10 off
    assert metrics.thickness_spread(uneven) == pytest.approx(0.5)
    assert np.isnan(metrics.thickness_spread([(0, 0, 100, 0, 10)]))  # no line has two pieces


def test_centre_lines_on_the_truth_score_perfectly():
    truth = [(0, 0, 200, 0, 10), (0, 0, 0, 100, 10)]
    scores = metrics.centre_line_scores(truth, truth)
    assert scores.precision == 1 and scores.recall == 1 and scores.f1 == 1
    assert scores.thickness_error == 0


def test_centre_lines_count_length_direction_and_thickness():
    truth = [(0, 0, 200, 0, 10)]
    half = metrics.centre_line_scores([(0, 3, 100, 3, 15)], truth)  # within half the thickness
    assert half.precision == 1 and half.recall == pytest.approx(0.5, abs=0.03)
    assert half.thickness_error == pytest.approx(0.5)
    across = metrics.centre_line_scores([(100, -50, 100, 50, 10)], truth)  # crosses it, wrong way
    assert across.precision == 0 and np.isnan(across.thickness_error)
    rough = metrics.centre_line_scores([(0, 0, 200, 0, 20)], truth, [True])
    assert rough.precision == 1 and np.isnan(rough.thickness_error)  # unreliable truth left out


def test_centre_lines_with_nothing_on_one_side():
    nothing = metrics.centre_line_scores([], [])
    assert nothing.precision == 1 and nothing.recall == 1 and np.isnan(nothing.thickness_error)
    empty = metrics.centre_line_scores([], [(0, 0, 100, 0, 10)])
    assert empty.precision == 0 and empty.recall == 0
    nothing_true = metrics.centre_line_scores([(0, 0, 100, 0, 10)], [])
    assert nothing_true.precision == 0 and nothing_true.recall == 1


def test_opening_width_error():
    truth = [(100.0, 100.0, 40.0), (300.0, 100.0, 80.0)]
    detected = [(102.0, 100.0, 50.0), (300.0, 100.0, 80.0), (600.0, 0.0, 10.0)]
    assert metrics.opening_width_error(detected, truth) == pytest.approx((0.25 + 0) / 2)
    assert np.isnan(metrics.opening_width_error([], truth))


def test_room_matches_by_overlap():
    square = [(10.0, 10.0), (60.0, 10.0), (60.0, 60.0), (10.0, 60.0)]
    shifted = [(15.0, 10.0), (65.0, 10.0), (65.0, 60.0), (15.0, 60.0)]
    elsewhere = [(70.0, 70.0), (90.0, 70.0), (90.0, 90.0), (70.0, 90.0)]
    matches = metrics.room_matches([elsewhere, shifted, [(0.0, 0.0)]], [square, elsewhere], (100, 100))
    assert matches == {0: 1, 1: 0}
    assert metrics.room_matches([], [square], (100, 100)) == {}
