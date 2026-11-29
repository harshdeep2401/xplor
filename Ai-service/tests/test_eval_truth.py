"""The vector ground truth (eval/truth.py): WKT parsing, the crop the
training data was cut with, and labels turned into walls / openings / rooms."""

import json
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from eval import truth


def test_polygons_reads_outer_rings_of_polygons_and_multipolygons():
    assert truth.polygons("POLYGON ((0 0, 10 0, 10 5, 0 0))") == [[(0, 0), (10, 0), (10, 5), (0, 0)]]
    with_hole = "POLYGON ((0 0, 10 0, 10 10, 0 10, 0 0), (2 2, 3 2, 3 3, 2 2))"
    assert truth.polygons(with_hole) == [[(0, 0), (10, 0), (10, 10), (0, 10), (0, 0)]]
    multi = "MULTIPOLYGON (((0 0, 1 0, 1 1, 0 0)), ((5 5, 6 5, 6 6, 5 5), (5.2 5.2, 5.3 5.2, 5.3 5.3, 5.2 5.2)))"
    rings = truth.polygons(multi)
    assert len(rings) == 2 and rings[1][0] == (5, 5)


def test_content_crop_and_transform():
    mask = np.zeros((1000, 3000), np.uint8)
    mask[400:600, 500:2500] = 1
    pad = int(0.04 * 3000)
    assert truth.content_crop(mask) == (400 - pad, 599 + pad, 500 - pad, 2499 + pad)
    x0, y0, sx, sy = truth.crop_transform(mask)
    assert (x0, y0) == (500 - pad, 400 - pad)
    assert sx == pytest.approx(1024 / 2240, abs=1e-3) and sy == pytest.approx(sx, abs=1e-2)
    # A small plan is cropped but not shrunk.
    small = np.zeros((200, 300), np.uint8)
    small[50:150, 50:250] = 1
    assert truth.crop_transform(small)[2:] == (1.0, 1.0)
    assert truth.to_crop(100.5, 100.5, (100.0, 100.0, 1.0, 1.0)) == (0.5, 0.5)


def meta() -> dict:
    return {
        "items": [
            {"cls": "wall", "sub": "External", "wkt": "POLYGON ((0 0, 200 0, 200 20, 0 20, 0 0))"},
            {"cls": "wall", "sub": "", "wkt": "POLYGON ((100 20, 110 20, 110 120, 100 120, 100 20))"},
            # An L-shaped piece: centre line and thickness are rough.
            {"cls": "wall", "sub": "", "wkt": "POLYGON ((0 200, 100 200, 100 300, 90 300, 90 210, 0 210, 0 200))"},
            {"cls": "window", "sub": "Regular", "wkt": "POLYGON ((20 0, 60 0, 60 20, 20 20, 20 0))"},
            {"cls": "door", "sub": "Swing Beside", "wkt": "POLYGON ((100 40, 110 40, 110 80, 100 80, 100 40))"},
            {"cls": "room", "sub": "Bath", "wkt": "POLYGON ((0 20, 100 20, 100 120, 0 120, 0 20))"},
            {"cls": "icon", "sub": "", "wkt": "POLYGON ((0 0, 1 0, 1 1, 0 0))"},
            {"cls": "wall", "sub": "", "wkt": "POLYGON ((0 0, 1 1, 0 0))"},  # degenerate: skipped
        ]
    }


def test_truth_from_meta():
    t = truth.truth_from_meta(meta(), (0.0, 0.0, 1.0, 1.0))
    assert len(t.walls) == 3
    outer, inner, bent = t.walls
    assert outer.exterior and not inner.exterior
    assert outer.thickness == pytest.approx(20) and inner.thickness == pytest.approx(10)
    assert np.hypot(outer.x2 - outer.x1, outer.y2 - outer.y1) == pytest.approx(200)
    assert (outer.y1 + outer.y2) / 2 == pytest.approx(10)  # the centre line
    assert not outer.irregular and bent.irregular
    window, door = t.openings
    assert window.kind == "window" and window.width == pytest.approx(40)
    assert door.kind == "door" and door.width == pytest.approx(40)
    assert [r.name for r in t.rooms] == ["Bath"] and len(t.rooms[0].points) == 5


def test_load_truth_from_a_plan_folder(tmp_path: Path):
    (tmp_path / "meta.json").write_text(json.dumps(meta()), encoding="utf-8")
    full = np.zeros((400, 400), np.uint8)
    full[0:310, 0:210] = 1
    Image.fromarray(full).save(tmp_path / "mask.png")
    t = truth.load_truth(tmp_path)
    assert len(t.walls) == 3 and len(t.openings) == 2
