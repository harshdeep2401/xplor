"""Every detector's output matches the shared detection-v1 contract
(contracts/detection-v1.schema.json), the shape the Node bridge relies on."""

import json
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator
from referencing import Registry, Resource

from app.config import settings
from app.main import app
from app.services import detector, segmenter
from app.services.vectorize import vectorize
from tests.test_service import AUTH, SECRET, png_bytes, upload
from tests.test_vectorize import two_room_plan

SCHEMA_FILE = Path(__file__).resolve().parents[2] / "contracts" / "detection-v1.schema.json"
SCHEMA = json.loads(SCHEMA_FILE.read_text(encoding="utf-8"))
REGISTRY: Registry[Any] = Registry().with_resource(SCHEMA["$id"], Resource.from_contents(SCHEMA))


def validator(definition: str | None = None) -> Draft202012Validator:
    schema = SCHEMA if definition is None else {"$ref": f"{SCHEMA['$id']}#/$defs/{definition}"}
    return Draft202012Validator(schema, registry=REGISTRY)


def assert_valid(instance: Any, definition: str | None = None) -> None:
    errors = sorted(validator(definition).iter_errors(instance), key=lambda e: list(e.path))
    assert not errors, "\n".join(f"{list(e.path)}: {e.message}" for e in errors)


def drawn_plan() -> np.ndarray:
    """A plan image the heuristic finds walls and a room in."""
    img = np.full((400, 500, 3), 255, np.uint8)
    cv2.rectangle(img, (50, 50), (450, 350), (0, 0, 0), 8)
    cv2.line(img, (250, 50), (250, 350), (0, 0, 0), 8)
    return img


def test_the_schema_itself_is_valid():
    Draft202012Validator.check_schema(SCHEMA)


def test_vectorized_mask_matches_the_contract():
    result = vectorize(two_room_plan()).model_dump()
    assert result["walls"] and result["rooms"] and result["doors"] and result["windows"]
    assert_valid(result)


def test_an_empty_detection_matches_the_contract():
    assert_valid(vectorize(np.zeros((50, 50), np.uint8)).model_dump())


def test_heuristic_response_matches_the_contract(monkeypatch):
    monkeypatch.setattr(settings, "fastapi_secret", SECRET)
    monkeypatch.setattr(settings, "detector", "opencv")
    with TestClient(app) as client:
        body = upload(client, data=png_bytes(drawn_plan())).json()
    assert body["status"] == "completed"
    assert body["detection"]["walls"]
    assert_valid(body["detection"])
    assert_valid(body["metadata"], "metadata")


def test_the_contract_rejects_what_the_bridge_cannot_read():
    wall = {"id": "w", "startX": 0, "startY": 0, "endX": 10, "endY": 0, "thickness": 8}
    assert not validator().is_valid({"walls": [{**wall, "startX": "0"}]})
    assert not validator().is_valid({"walls": [wall], "extra": 1})


@pytest.mark.skipif(not settings.model_file.is_file(), reason="needs the trained weights (Model/best.pt)")
def test_trained_model_response_matches_the_contract(monkeypatch):
    monkeypatch.setattr(settings, "fastapi_secret", SECRET)
    monkeypatch.setattr(settings, "detector", "unet")
    try:
        with TestClient(app) as client:
            ready, _, error = detector.status()
            assert ready, error
            resp = client.post(
                "/process-floor-plan",
                headers=AUTH,
                data={"jobId": "j-model"},
                files={"image": ("plan.png", png_bytes(drawn_plan()), "image/png")},
            )
    finally:
        segmenter._segmenter = None  # don't leak the loaded model into other tests
    body = resp.json()
    assert resp.status_code == 200 and body["status"] == "completed"
    assert body["metadata"]["method"] == "unet-mitb3"
    assert_valid(body["detection"])
    assert_valid(body["metadata"], "metadata")
