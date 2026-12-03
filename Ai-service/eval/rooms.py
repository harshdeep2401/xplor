"""
What the suggestions eval (P6.0, server/scripts/evalSuggestions.ts) needs from
one labelled plan: the detection the server imports, the labelled rooms with
their names (outdoor areas left out) and the true door widths, all in
img_c.png pixels. The server sets the plan's scale from the door widths and
names the imported rooms from the labels, then furnishes them.
"""

import re
from typing import Any

from eval.truth import Truth

# Terraces and balconies: labelled as rooms, but no walls close them.
OUTDOOR = re.compile(r"outdoor", re.IGNORECASE)


def plan_facts(detection: dict[str, Any], truth: Truth) -> dict[str, Any]:
    """One plan's entry in the export: detection-v1, named indoor rooms, door widths."""
    return {
        "detection": detection,
        "rooms": [
            {"name": room.name, "points": [[round(x, 2), round(y, 2)] for x, y in room.points]}
            for room in truth.rooms
            if not OUTDOOR.search(room.name)
        ],
        "doorWidths": [round(o.width, 2) for o in truth.openings if o.kind == "door"],
    }
