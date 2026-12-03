"""
Export labelled plans for the suggestions eval (P6.0): per plan, the ORACLE
detection (the vectorizer on the ground-truth mask, so no model and no GPU are
needed and every run gets the same walls), the named indoor rooms and the true
door widths (eval/rooms.py). The server measures suggestions on them:

    uv run python eval/export_rooms.py --data D:/TrainXPLOR/data/processed/test
    (from server/) npm run eval:suggestions -- ../Ai-service/eval/results/rooms.json

Writes --out (default eval/results/rooms.json, not committed: the plans are the
dataset's, not ours to publish).
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SERVICE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE_ROOT))

from app.services import vectorize  # noqa: E402
from eval.rooms import plan_facts  # noqa: E402
from eval.truth import load_truth  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", type=Path, required=True, help="a split folder of labelled plans")
    parser.add_argument("--limit", type=int, default=0, help="first N plans by name (0 = all)")
    parser.add_argument("--out", type=Path, default=SERVICE_ROOT / "eval" / "results" / "rooms.json")
    args = parser.parse_args()

    folders = sorted(p for p in args.data.iterdir() if (p / "mask_c.png").is_file() and (p / "meta.json").is_file())
    if args.limit:
        folders = folders[: args.limit]
    plans = {}
    for folder in folders:
        gt = np.array(Image.open(folder / "mask_c.png"))  # palette PNG: the values are class ids
        detection = vectorize.vectorize(gt).model_dump()
        plans[folder.name] = plan_facts(detection, load_truth(folder))

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps({"split": args.data.name, "plans": plans}), encoding="utf-8")
    print(f"{len(plans)} plans -> {args.out}")


if __name__ == "__main__":
    main()
