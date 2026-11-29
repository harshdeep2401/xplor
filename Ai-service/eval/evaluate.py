"""
Score the detectors on labelled plans: the yardstick for detection work (wall
clean-up, new classes...). Same plans, same metrics, every run.

    uv run python eval/evaluate.py --data D:/TrainXPLOR/data/processed/test
    uv run python eval/evaluate.py --data ... --limit 50 --detectors unet
    uv run python eval/evaluate.py --data ... --save-baseline   (after a change is accepted)

Report on the TEST split: the model was trained on train/val, so scoring on
those flatters it. Tune clean-up thresholds on the VAL split
(D:/TrainXPLOR/data/processed/val), then report on test, so the yardstick is
not tuned to. Each plan directory needs `img_c.png` (the plan), `mask_c.png`
(ground-truth class ids 0-4 as a palette PNG, same size), and `meta.json` +
`mask.png` (the vector labels in full-image pixels, see eval/truth.py). DATA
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
  rooms    closed rooms of the stored plan as a share of the true rooms
           (capped at 100%), and the count error

Import metrics: the detection goes through the server's real import
(server/scripts/evalImport.ts: bridge -> home document -> derived rooms) and
is compared with the VECTOR labels (eval/truth.py):
  wall runs       one straight wall line however many pieces it is cut into
                  (metrics.wall_runs), counted against the true runs; the share
                  of plans within +-15% and the number at 2x or more
  centre lines    precision / recall / F1 of the walls' centre lines against the
                  true ones (same direction, within half the true thickness)
  thickness       error against the true wall's thickness on matched length;
                  spread = how unevenly thick the pieces of one line are;
                  exterior right = share of the detected wall length classed
                  exterior / interior as labelled (`External`); detection-v1
  openings        share kept by the bridge, share not fitting on their wall,
                  width error against the true door / window
  rooms           true rooms (outdoor areas left out) matched by a stored room
                  (IoU >= 0.5), and the share of those typed right (true type
                  from the room's label name, the app's type from size/shape)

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
import re
import shutil
import subprocess
import sys
import tempfile
import time
from dataclasses import asdict, dataclass, field, fields, replace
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
from app.services.wall_cleanup import DEFAULT_CONFIG, CleanupConfig  # noqa: E402
from eval import metrics  # noqa: E402
from eval.truth import Truth, load_truth  # noqa: E402

DETECTORS = ("opencv", "unet", "oracle")
BASELINE = SERVICE_ROOT / "eval" / "baseline.json"
SERVER = SERVICE_ROOT.parent / "server"
# Terraces and balconies: labelled as rooms, but no walls close them.
OUTDOOR = re.compile(r"outdoor", re.IGNORECASE)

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
# What the import stores, against the vector labels (P1).
IMPORT_COLUMNS = [
    ("runs", "Wall runs"),
    ("true_runs", "True runs"),
    ("run_count_err", "**Run count err**"),
    ("run_within15", "**Runs within 15%**"),
    ("run_double", "Plans at 2x+"),
    ("cl_p", "Centre P"),
    ("cl_r", "Centre R"),
    ("cl_f1", "**Centre F1**"),
    ("thick_err", "Thickness err"),
    ("thick_spread", "**Thickness spread**"),
    ("ext_acc", "**Exterior right**"),
    ("open_kept", "Openings kept"),
    ("open_misfit", "Openings not fitting"),
    ("door_width_err", "Door width err"),
    ("win_width_err", "Window width err"),
    ("room_matched", "**Rooms matched**"),
    ("room_type_acc", "Room type right"),
]
TABLES = [
    ("Detection", SUMMARY_COLUMNS),
    ("Import (what the stored plan gets, against the vector labels)", IMPORT_COLUMNS),
]
PERCENT = {"ext_acc", "room_recall", "run_within15", "open_kept", "open_misfit", "room_matched", "room_type_acc"}
# Summed over plans instead of averaged.
COUNTS = {"run_double"}


@dataclass
class Plan:
    name: str
    image: Path
    mask: Path
    folder: Path


@dataclass
class Run:
    rows: list[dict[str, Any]] = field(default_factory=list)
    detections: dict[str, dict[str, Any]] = field(default_factory=dict)
    truths: dict[str, Truth] = field(default_factory=dict)
    shapes: dict[str, tuple[int, ...]] = field(default_factory=dict)
    true_openings: dict[str, dict[str, list[tuple[float, float, float]]]] = field(default_factory=dict)
    cleanup: CleanupConfig = DEFAULT_CONFIG


def parse_cleanup(text: str) -> CleanupConfig:
    """ "name=value,..." -> CleanupConfig (the defaults for anything not named)."""
    known = {f.name for f in fields(CleanupConfig)}
    values: dict[str, Any] = {}
    for item in filter(None, (part.strip() for part in text.split(","))):
        name, _, value = item.partition("=")
        if name not in known:
            sys.exit(f"Unknown clean-up setting {name!r}; known: {', '.join(sorted(known))}")
        kind = type(getattr(DEFAULT_CONFIG, name))  # int, float or str, as the field is
        values[name] = kind(float(value)) if kind is not str else value
    return replace(DEFAULT_CONFIG, **values)


def find_plans(data: Path, limit: int) -> list[Plan]:
    plans = sorted(
        (
            Plan(p.name, p / "img_c.png", p / "mask_c.png", p)
            for p in data.iterdir()
            if (p / "img_c.png").is_file() and (p / "mask_c.png").is_file()
        ),
        key=lambda plan: plan.name,
    )
    return plans[:limit] if limit else plans


def detect(name: str, img: Any, gt: Any, cleanup: CleanupConfig) -> DetectionResult:
    if name == "opencv":
        return opencv_detecter.detect(img)[0]
    if name == "unet":
        return _detect_unet(img, cleanup)[0]
    return vectorize.vectorize(gt, config=cleanup)


def score_plan(plan: Plan, detectors: list[str], run: Run) -> None:
    img = cv2.imread(str(plan.image), cv2.IMREAD_COLOR)
    gt = np.array(Image.open(plan.mask))  # palette PNG: the values are class ids
    structure = np.isin(gt, (WALL, DOOR, WINDOW)).astype(np.uint8)
    true_doors = metrics.true_openings(gt, DOOR)
    true_windows = metrics.true_openings(gt, WINDOW)
    oracle = vectorize.vectorize(gt)
    run.truths[plan.name] = load_truth(plan.folder)
    run.shapes[plan.name] = gt.shape
    run.true_openings[plan.name] = {"door": true_doors, "window": true_windows}

    for name in detectors:
        started = time.monotonic()
        result = detect(name, img, gt, run.cleanup)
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
                "ext_acc": metrics.exterior_accuracy(
                    [(w.startX, w.startY, w.endX, w.endY, w.thickness) for w in result.walls],
                    [w.exterior for w in result.walls],
                    [(w.x1, w.y1, w.x2, w.y2, w.thickness) for w in run.truths[plan.name].walls],
                    [w.exterior for w in run.truths[plan.name].walls],
                ),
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


def run_import(detections: dict[str, dict[str, Any]], room_names: list[str]) -> dict[str, Any]:
    """Run detections through the server's floor-plan import (Node,
    server/scripts/evalImport.ts)."""
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "detections.json"
        src.write_text(json.dumps({"detections": detections, "roomNames": room_names}))
        proc = subprocess.run(
            ["npx", "tsx", "scripts/evalImport.ts", str(src)],
            cwd=SERVER,
            capture_output=True,
            text=True,
            shell=sys.platform == "win32",
        )
    if proc.returncode != 0:
        raise RuntimeError(f"server/scripts/evalImport.ts failed:\n{proc.stderr}")
    result: dict[str, Any] = json.loads(proc.stdout)
    return result


def import_scores(
    facts: dict[str, Any] | None, truth: Truth, shape: tuple[int, ...], openings: dict[str, Any], types: dict[str, Any]
) -> dict[str, Any]:
    """The per-plan import columns (IMPORT_COLUMNS) for one stored plan."""
    nan = float("nan")
    if facts is None:  # the import refused the detection: nothing stored
        facts = {"walls": [], "openings": [], "rooms": []}
    walls = [tuple(w) for w in facts["walls"]]
    true_walls = [(w.x1, w.y1, w.x2, w.y2, w.thickness) for w in truth.walls]
    runs, true_runs = len(metrics.wall_runs(walls)), len(metrics.wall_runs(true_walls))
    centre = metrics.centre_line_scores(walls, true_walls, [w.irregular for w in truth.walls])
    kept = facts["openings"]

    def widths(kind: str) -> float:
        mine = [(o["x"], o["y"], o["width"]) for o in kept if o["type"] == kind]
        return metrics.opening_width_error(mine, openings[kind])

    indoor = [r for r in truth.rooms if not OUTDOOR.search(r.name)]
    matches = metrics.room_matches([r["points"] for r in facts["rooms"]], [r.points for r in indoor], shape)
    typed = [(types.get(indoor[i].name), facts["rooms"][j]["type"]) for i, j in matches.items()]
    typed = [(want, got) for want, got in typed if want]
    return {
        "runs": runs,
        "true_runs": true_runs,
        "run_count_err": metrics.count_error(runs, true_runs),
        "run_within15": float(abs(runs - true_runs) <= 0.15 * true_runs),
        "run_double": float(true_runs > 0 and runs >= 2 * true_runs),
        "cl_p": centre.precision,
        "cl_r": centre.recall,
        "cl_f1": centre.f1,
        "thick_err": centre.thickness_error,
        "thick_spread": metrics.thickness_spread(walls),
        "stored_walls": len(walls),
        "stored_openings": len(kept),
        "open_misfit": sum(not o["fits"] for o in kept) / len(kept) if kept else nan,
        "door_width_err": widths("door"),
        "win_width_err": widths("window"),
        "true_indoor_rooms": len(indoor),
        "room_matched": len(matches) / len(indoor) if indoor else nan,
        "room_type_acc": sum(want == got for want, got in typed) / len(typed) if typed else nan,
        "scene_rooms": len(facts["rooms"]),
    }


def add_import_scores(run: Run) -> None:
    names = sorted({room.name for truth in run.truths.values() for room in truth.rooms})
    result = run_import(run.detections, names)
    for row in run.rows:
        plan = row["plan"]
        facts = result["plans"][f"{plan}/{row['detector']}"]
        row.update(
            import_scores(facts, run.truths[plan], run.shapes[plan], run.true_openings[plan], result["roomNameTypes"])
        )
        found = row["doors"] + row["windows"]
        row["open_kept"] = row["stored_openings"] / found if found else float("nan")
        scene, true = row["scene_rooms"], row["true_rooms"]
        row["room_recall"] = min(scene, true) / true if true else 1.0
        row["room_count_err"] = metrics.count_error(scene, true)


def means(rows: list[dict[str, Any]], detectors: list[str]) -> dict[str, dict[str, float]]:
    """Per detector: the mean of each column over plans (NaN = not applicable
    to that plan, left out), or the sum for COUNTS."""
    out: dict[str, dict[str, float]] = {}
    for name in detectors:
        mine = [r for r in rows if r["detector"] == name]
        out[name] = {}
        for key, _ in SUMMARY_COLUMNS + IMPORT_COLUMNS:
            values = np.array([r[key] for r in mine], dtype=float)
            if key in COUNTS:
                out[name][key] = float(np.nansum(values))
            else:
                out[name][key] = float(np.nanmean(values)) if (~np.isnan(values)).any() else float("nan")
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
        # The wall clean-up thresholds the unet and oracle detections used.
        "cleanup": asdict(run.cleanup),
        "weightsSha256": (segmenter._fingerprint or "")[:12] if "unet" in detectors else None,
        "device": device,
        # Per detector: equal hashes = identical detections.
        "outputSha256": {name: output_hash(name) for name in detectors},
        "python": platform.python_version(),
        "torch": torch.__version__,
        "opencv": cv2.__version__,
    }


def _nan_to_null(value: Any) -> Any:
    """summary.json is strict JSON: NaN (a metric that doesn't apply) is written as null."""
    if isinstance(value, dict):
        return {k: _nan_to_null(v) for k, v in value.items()}
    if isinstance(value, float) and np.isnan(value):
        return None
    return value


def _fmt(key: str, value: float | None) -> str:
    if value is None or np.isnan(value):
        return "n/a"
    if key in PERCENT:
        return f"{value:.1%}"
    if key in COUNTS or key == "ms":
        return f"{value:.0f}"
    if key in ("runs", "true_runs"):
        return f"{value:.1f}"
    return f"{value:.3f}"


def _delta(key: str, value: float | None, before: float | None) -> str:
    if value is None or before is None or key == "ms" or np.isnan(value) or np.isnan(before):
        return ""
    diff = value - before
    if abs(diff) < 0.0005:
        return " (=)"
    if key in COUNTS:
        return f" ({diff:+.0f})"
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
    for title, columns in TABLES:
        header = "| Detector | " + " | ".join(label for _, label in columns) + " |"
        lines += ["", f"## {title}", "", header, "|---" * (len(columns) + 1) + "|"]
        for name, values in summary["means"].items():
            before = (baseline or {}).get("means", {}).get(name, {})
            cells = [_fmt(key, values[key]) + _delta(key, values[key], before.get(key)) for key, _ in columns]
            lines.append(f"| {name} | " + " | ".join(cells) + " |")
    lines += [
        "",
        "`oracle` = vectorization of the ground-truth mask (upper bound for the current vectorizer). "
        "Runs within 15% is a share of plans; Plans at 2x+ is a number of plans. Room types: the app "
        "types an unlabelled room from its size at the default 40 px/m, which is not these plans' scale.",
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
    parser.add_argument(
        "--cleanup",
        default="",
        help="wall clean-up thresholds to try, e.g. chamfer_len=4,spur_len=2 (app/services/wall_cleanup.py)",
    )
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

    run = Run(cleanup=parse_cleanup(args.cleanup))
    started = time.monotonic()
    for i, plan in enumerate(plans, 1):
        score_plan(plan, detectors, run)
        if i % 25 == 0 or i == len(plans):
            print(f"  {i}/{len(plans)} plans ({time.monotonic() - started:.0f} s)")

    print("Running the detections through the server's import...")
    add_import_scores(run)

    summary = {"manifest": manifest(args.data, plans, detectors, run, device), "means": means(run.rows, detectors)}
    baseline = json.loads(BASELINE.read_text(encoding="utf-8")) if BASELINE.is_file() else None

    args.out.mkdir(parents=True, exist_ok=True)
    with open(args.out / "per_plan.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(run.rows[0]))
        writer.writeheader()
        writer.writerows(run.rows)
    (args.out / "summary.json").write_text(
        json.dumps(_nan_to_null(summary), indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )
    text = summarize(summary, None if args.save_baseline else baseline)
    (args.out / "summary.md").write_text(text, encoding="utf-8")
    print(text)

    if args.save_baseline:
        shutil.copyfile(args.out / "summary.json", BASELINE)
        BASELINE.with_suffix(".md").write_text(text, encoding="utf-8")
        print(f"Saved as the new baseline: {BASELINE.relative_to(SERVICE_ROOT)} (+ .md)")


if __name__ == "__main__":
    main()
