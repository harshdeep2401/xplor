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
