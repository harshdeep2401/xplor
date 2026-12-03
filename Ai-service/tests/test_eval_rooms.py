"""What the suggestions eval gets from one labelled plan (eval/rooms.py)."""

from eval.rooms import OUTDOOR, plan_facts
from eval.truth import TrueOpening, TrueRoom, Truth


def test_plan_facts_keeps_indoor_rooms_and_door_widths():
    truth = Truth(
        rooms=[
            TrueRoom("Bedroom", [(0.0, 0.0), (100.123, 0.0), (100.123, 80.0)]),
            TrueRoom("Outdoor", [(0.0, 0.0), (5.0, 0.0), (5.0, 5.0)]),
        ],
        openings=[TrueOpening("door", 10, 10, 36.456), TrueOpening("window", 20, 20, 60)],
    )
    detection: dict[str, list[object]] = {"walls": [], "doors": [], "windows": []}
    facts = plan_facts(detection, truth)
    assert facts["detection"] is detection
    assert facts["rooms"] == [{"name": "Bedroom", "points": [[0.0, 0.0], [100.12, 0.0], [100.12, 80.0]]}]
    assert facts["doorWidths"] == [36.46]


def test_outdoor_names():
    assert OUTDOOR.search("Outdoor Terrace") and not OUTDOOR.search("LivingRoom")
