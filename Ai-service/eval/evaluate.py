"""
Score the detectors on labelled plans: the yardstick for detection work (wall
clean-up, new classes...). Same plans, same metrics, every run.

    uv run python eval/evaluate.py --data D:/TrainXPLOR/data/processed/test
    uv run python eval/evaluate.py --data ... --limit 50 --detectors unet
    uv run python eval/evaluate.py --data ... --save-baseline   (after a change is accepted)

Use the TEST split only: the model was trained on train/val, so scoring on
those flatters it. Each plan directory needs `img_c.png` (the plan) and
`mask_c.png` (ground-truth class ids 0-4 as a palette PNG, same size). DATA
can also come from EVAL_DATA (environment or Ai-service/.env).

Detectors:
  opencv  the classical heuristic
  unet    the trained model + vectorization (needs Model/best.pt)
  oracle  vectorization of the GROUND-TRUTH mask: the best the vectorizer can
          do with a perfect model, i.e. what the vectorizer itself loses

Metrics (eval/metrics.py), all on the detection-v1 output the server receives:
  walls    pixel precision / recall / F1 with a 3 px tolerance, IoU with
           none, and the wall count's error against the oracle's count
  doors    precision / recall / F1 of door centres matched to true door
           blobs, and the count error; windows the same
  rooms    the detection goes through the server's bridge and converter
           (eval/bridge_rooms.ts); closed rooms in the 3D scene as a share of
           the true rooms (capped at 100%), and the count error

Writes to --out (default eval/results/, not committed): per_plan.csv,
summary.json and summary.md. The summary's manifest (plans, weights, versions,
an output hash) says whether two runs are comparable and whether they produced
identical detections. eval/baseline.json (committed) is the reference: the
summary shows the change against it.
"""

import argparse
import csv
import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from dotenv import dotenv_values
from PIL import Image

SERVICE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE_ROOT))

from app.schemas import DetectionResult  # noqa: E402
from app.services import opencv_detecter, segmenter, vectorize  # noqa: E402
from app.services.detector import _detect_unet  # noqa: E402
from app.services.vectorize import DOOR, WALL, WINDOW  # noqa: E402
from eval import metrics  # noqa: E402

DETECTORS = ("opencv", "unet", "oracle")
BASELINE = SERVICE_ROOT / "eval" / "baseline.json"

# Per-plan columns averaged into the summary, with their labels; the bold ones
# are the headline numbers.
SUMMARY_COLUMNS = [
    ("wall_p", "Wall P"),
    ("wall_r", "Wall R"),
    ("wall_f1", "**Wall F1**"),
    ("wall_iou", "Wall IoU"),
    ("wall_count_err", "Wall count err"),
    ("door_f1", "**Door F1**"),
    ("door_count_err", "Door count err"),
    ("win_f1", "**Window F1**"),
    ("win_count_err", "Window count err"),
    ("room_recall", "**Rooms closed**"),
    ("room_count_err", "Room count err"),
    ("ms", "ms / plan"),
]
PERCENT = {"room_recall"}


@dataclass
class Plan:
    name: str
    image: Path
    mask: Path


@dataclass
class Run:
    rows: list[dict[str, Any]] = field(default_factory=list)
    detections: dict[str, dict[str, Any]] = field(default_factory=dict)


def find_plans(data: Path, limit: int) -> list[Plan]:
    plans = sorted(
        (
            Plan(p.name, p / "img_c.png", p / "mask_c.png")
            for p in data.iterdir()
            if (p / "img_c.png").is_file() and (p / "mask_c.png").is_file()
        ),
        key=lambda plan: plan.name,
    )
    return plans[:limit] if limit else plans


def detect(name: str, img: Any, gt: Any) -> DetectionResult:
    if name == "opencv":
        return opencv_detecter.detect(img)[0]
    if name == "unet":
        return _detect_unet(img)[0]
    return vectorize.vectorize(gt)


def score_plan(plan: Plan, detectors: list[str], run: Run) -> None:
    img = cv2.imread(str(plan.image), cv2.IMREAD_COLOR)
    gt = np.array(Image.open(plan.mask))  # palette PNG: the values are class ids
    structure = np.isin(gt, (WALL, DOOR, WINDOW)).astype(np.uint8)
    true_doors = metrics.true_openings(gt, DOOR)
    true_windows = metrics.true_openings(gt, WINDOW)
    oracle = vectorize.vectorize(gt)

    for name in detectors:
        started = time.monotonic()
        result = detect(name, img, gt)
        ms = (time.monotonic() - started) * 1000

        walls = metrics.wall_scores(result.walls, structure)
        doors = metrics.match_scores(
            metrics.opening_matches(result.doors, true_doors), len(result.doors), len(true_doors)
        )
        windows = metrics.match_scores(
            metrics.opening_matches(result.windows, true_windows), len(result.windows), len(true_windows)
        )
        run.detections[f"{plan.name}/{name}"] = result.model_dump()
        run.rows.append(
            {
                "plan": plan.name,
                "detector": name,
                "ms": round(ms),
                "walls": len(result.walls),
                "oracle_walls": len(oracle.walls),
                "wall_p": walls.precision,
                "wall_r": walls.recall,
                "wall_f1": walls.f1,
                "wall_iou": metrics.wall_iou(result.walls, structure),
                "wall_count_err": metrics.count_error(len(result.walls), len(oracle.walls)),
                "doors": len(result.doors),
                "true_doors": len(true_doors),
                "door_p": doors.precision,
                "door_r": doors.recall,
                "door_f1": doors.f1,
                "door_count_err": metrics.count_error(len(result.doors), len(true_doors)),
                "windows": len(result.windows),
                "true_windows": len(true_windows),
                "win_p": windows.precision,
                "win_r": windows.recall,
                "win_f1": windows.f1,
                "win_count_err": metrics.count_error(len(result.windows), len(true_windows)),
                "true_rooms": len(oracle.rooms),
            }
        )


def count_scene_rooms(detections: dict[str, dict[str, Any]]) -> dict[str, int]:
    """Run detections through the server's bridge + converter (Node)."""
    server = SERVICE_ROOT.parent / "server"
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "detections.json"
        src.write_text(json.dumps(detections))
        proc = subprocess.run(
            ["npx", "tsx", str(SERVICE_ROOT / "eval" / "bridge_rooms.ts"), str(src)],
            cwd=server,
            capture_output=True,
            text=True,
            shell=sys.platform == "win32",
        )
    if proc.returncode != 0:
        raise RuntimeError(f"bridge_rooms.ts failed:\n{proc.stderr}")
    counts: dict[str, int] = json.loads(proc.stdout)
    return counts


def add_room_scores(run: Run) -> None:
    scene_rooms = count_scene_rooms(run.detections)
    for row in run.rows:
        scene, true = scene_rooms[f"{row['plan']}/{row['detector']}"], row["true_rooms"]
        row["scene_rooms"] = scene
        row["room_recall"] = min(scene, true) / true if true else 1.0
        row["room_count_err"] = metrics.count_error(scene, true)


def means(rows: list[dict[str, Any]], detectors: list[str]) -> dict[str, dict[str, float]]:
    out: dict[str, dict[str, float]] = {}
    for name in detectors:
        mine = [r for r in rows if r["detector"] == name]
        out[name] = {key: float(np.mean([r[key] for r in mine])) for key, _ in SUMMARY_COLUMNS}
    return out


def manifest(data: Path, plans: list[Plan], detectors: list[str], run: Run, device: str | None) -> dict[str, Any]:
    """What makes two runs comparable (same plans, weights, code versions) and
    a hash of every detection, which is equal only if the outputs are."""
    import torch

    names = "\n".join(p.name for p in plans)

    def output_hash(detector: str) -> str:
        mine = {key: value for key, value in run.detections.items() if key.endswith(f"/{detector}")}
        return hashlib.sha256(json.dumps(mine, sort_keys=True).encode()).hexdigest()[:12]

    return {
        "date": datetime.now(UTC).isoformat(timespec="seconds"),
        "data": str(data),
        "plans": len(plans),
        "plansSha256": hashlib.sha256(names.encode()).hexdigest()[:12],
        "detectors": detectors,
        "weightsSha256": (segmenter._fingerprint or "")[:12] if "unet" in detectors else None,
        "device": device,
        # Per detector: equal hashes = identical detections.
        "outputSha256": {name: output_hash(name) for name in detectors},
        "python": platform.python_version(),
        "torch": torch.__version__,
        "opencv": cv2.__version__,
    }


def _fmt(key: str, value: float) -> str:
    if key in PERCENT:
        return f"{value:.1%}"
    if key == "ms":
        return f"{value:.0f}"
    return f"{value:.3f}"


def _delta(key: str, value: float, before: float | None) -> str:
    if before is None or key == "ms":
        return ""
    diff = value - before
    if abs(diff) < 0.0005:
        return " (=)"
    return f" ({diff:+.1%})" if key in PERCENT else f" ({diff:+.3f})"


def summarize(summary: dict[str, Any], baseline: dict[str, Any] | None) -> str:
    info = summary["manifest"]
    lines = [
        f"# Detector evaluation: {info['plans']} plans from `{info['data']}`",
        "",
        "Means over plans (eval/evaluate.py explains each metric). Count errors: |found - true| / true, "
        "lower is better; walls are counted against the oracle.",
    ]
    if baseline:
        b = baseline["manifest"]
        same = b["plansSha256"] == info["plansSha256"]
        lines.append(
            f"In brackets: change against eval/baseline.json ({b['date']}, {b['plans']} plans"
            f"{'' if same else ', DIFFERENT plans: not comparable'})."
        )
    header = "| Detector | " + " | ".join(label for _, label in SUMMARY_COLUMNS) + " |"
    lines += ["", header, "|---" * (len(SUMMARY_COLUMNS) + 1) + "|"]
    for name, values in summary["means"].items():
        before = (baseline or {}).get("means", {}).get(name, {})
        cells = [_fmt(key, values[key]) + _delta(key, values[key], before.get(key)) for key, _ in SUMMARY_COLUMNS]
        lines.append(f"| {name} | " + " | ".join(cells) + " |")
    lines += [
        "",
        "`oracle` = vectorization of the ground-truth mask (upper bound for the current vectorizer).",
        "",
        "Run: " + ", ".join(f"{k} `{v}`" for k, v in info.items() if k not in ("data", "plans")),
        "",
    ]
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    default_data = os.environ.get("EVAL_DATA") or dotenv_values(SERVICE_ROOT / ".env").get("EVAL_DATA")
    parser.add_argument("--data", type=Path, default=default_data, help="directory of plan folders")
    parser.add_argument("--limit", type=int, default=0, help="score only the first N plans (sorted by name)")
    parser.add_argument("--detectors", default=",".join(DETECTORS), help="subset of " + ",".join(DETECTORS))
    parser.add_argument("--out", type=Path, default=SERVICE_ROOT / "eval" / "results")
    parser.add_argument("--save-baseline", action="store_true", help="make this run the new eval/baseline.json")
    args = parser.parse_args()
    if not args.data:
        sys.exit("Give --data (or EVAL_DATA): a directory of plan folders with img_c.png + mask_c.png")

    detectors = [d.strip() for d in args.detectors.split(",") if d.strip()]
    unknown = set(detectors) - set(DETECTORS)
    if unknown:
        sys.exit(f"Unknown detector(s): {', '.join(sorted(unknown))}")
    plans = find_plans(args.data, args.limit)
    if not plans:
        sys.exit(f"No plans with img_c.png + mask_c.png under {args.data}")

    device = None
    if "unet" in detectors:
        segmenter.load()
        ready, device, error = segmenter.status()
        if not ready:
            sys.exit(f"Model not available: {error}")
        print(f"Model on {device}")

    run = Run()
    started = time.monotonic()
    for i, plan in enumerate(plans, 1):
        score_plan(plan, detectors, run)
        if i % 25 == 0 or i == len(plans):
            print(f"  {i}/{len(plans)} plans ({time.monotonic() - started:.0f} s)")

    print("Counting closed rooms through the server bridge...")
    add_room_scores(run)

    summary = {"manifest": manifest(args.data, plans, detectors, run, device), "means": means(run.rows, detectors)}
    baseline = json.loads(BASELINE.read_text(encoding="utf-8")) if BASELINE.is_file() else None

    args.out.mkdir(parents=True, exist_ok=True)
    with open(args.out / "per_plan.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(run.rows[0]))
        writer.writeheader()
        writer.writerows(run.rows)
    (args.out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    text = summarize(summary, None if args.save_baseline else baseline)
    (args.out / "summary.md").write_text(text, encoding="utf-8")
    print(text)

    if args.save_baseline:
        shutil.copyfile(args.out / "summary.json", BASELINE)
        BASELINE.with_suffix(".md").write_text(text, encoding="utf-8")
        print(f"Saved as the new baseline: {BASELINE.relative_to(SERVICE_ROOT)} (+ .md)")


if __name__ == "__main__":
    main()
