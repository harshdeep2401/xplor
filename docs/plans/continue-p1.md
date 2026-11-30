# Continue P1: accurate plan import (live handoff)

If a chat runs out of context, the next one starts here. Read `CLAUDE.md`, then
`docs/plans/product-plan.md` §P1 (and its "Since F9" note), then this file.

**State: P1 CLOSED (minimum done, 2026-11-29).** P1.1–P1.5 done; P1.6 OCR deferred by the user
(later); P1.7 DWG not in the beta. Next workstream: **P2 Realism** (`product-plan.md` §P2).

### P1.4 design (as built)

- Library: **`dxf` 5.3.1** (bjnortier, MIT, last release 2025-09, resolves INSERT blocks with
  their transforms), not `dxf-parser` (MIT, but last release 2021-11). GPL parsers (`dxf-json`,
  `@dxfom/dxf`) ruled out. Production audit clean. Its output is untyped: checked with Zod.
- `server/services/dxf/`: `read.ts` (file → segments, one opening per block insert, texts; units
  from `$INSUNITS`), `summary.ts` (layers + guessed roles, units guess from extents), `build.ts`
  (metres, y flipped, face pairs → centre lines with measured thickness, single lines 0.25 m on the
  outer boundary else 0.12 m, gaps at doors/windows filled, then the detection bridge at 100 px/m:
  weld, split, attach + fit openings, `legacyToHome`; labels from texts).
- `POST /api/projects/:id/import-dxf` (multipart `file`, optional `mapping` JSON field): without
  mapping → the layer summary only (nothing stored); with mapping → imports into an EMPTY project
  (409 `PROJECT_NOT_EMPTY` otherwise). The DXF file itself is not stored. ASCII DXF only (binary
  DXF → 422 with a clear message).

## Decisions (approved 2026-11-29, all as recommended)

1. **Targets** (kept after P1.1's numbers, user 2026-11-29; re-check after P1.2a): wall RUNS within
   ±15% of the true count on ≥80% of test plans, no plan at ≥2×; wall F1 drops ≤0.005, door/window
   F1 ≤0.01, rooms closed not at all; exterior/interior class accuracy ≥90%.
   **Outcome (user, 2026-11-29, P1.3): accepted at 63.0% within 15% and 4 plans at 2×** (the
   vectorizer on true masks reaches 80% and 0: the gap is the model's errors, and model work is
   outside P1). Every guard rail held; exterior accuracy 91.4% met its target. Revisit with model
   work (more data / retraining) or real-world plans later.
2. **"A wall" = a whole straight run** (what a homeowner counts and CubiCasa labels). The editor
   keeps splitting walls at T-junctions (rooms and dragging rely on shared corners).
3. **Thickness:** class values exterior 0.25 m, interior 0.12 m. Image imports: classes relative per
   plan (no scale yet), no re-snapping when the user calibrates. DXF: metre values directly.
4. **DXF is parsed on the server** (Node, `dxf-parser`, MIT): works with the GPU PC off, no AI.
   Output a home-v1 document directly.
5. **DXF units** when `$INSUNITS` is missing: guess from the extents (thousands → mm, tens → m),
   shown in the layer dialog so the user can change it.
6. **Test plans:** the user has NO DXF files (2026-11-29). P1.4 uses synthetic fixtures: small DXF
   files written as plain text in the tests (DXF is a text format), covering what real exports do:
   walls as two face lines on a wall layer, LWPOLYLINE walls, door/window blocks (INSERT), room
   TEXT/MTEXT, `$INSUNITS` in mm / m / missing, odd layer names. Flag in the P1.4 report that no
   real CAD export was tested. Image spot-checks: the stored uploads in `server/uploads/floor-plans/`
   (CubiCasa originals uploaded at full size).
7. **DWG: not in the beta.** The upload asks for DXF ("export to DXF from your CAD app"). LibreDWG
   (GPL, separate process) is the fallback to try if users ask; ODA's licence looks unsuited.
8. **OCR: decide after P1.5.** If yes: room names first, EasyOCR (uv + existing torch; no system
   binary, no ONNX); dimension-based scale second.
   **Outcome (user, 2026-11-29): OCR deferred, "later"; P2 comes next.** When it is picked up:
   it targets room-type accuracy (23% today, rooms typed by area at a wrong default scale) and the
   manual Calibrate step; it adds an optional `texts` field to detection-v1.

Method: tune thresholds on the **val** split (`D:/TrainXPLOR/data/processed/val`), report on **test**.

## Steps

| Step | Status | Notes |
|---|---|---|
| P1.1 Measure: fix the eval bridge, true vector ground truth, new metrics, baseline | ✅ done 2026-11-29 (AI check 79 tests, coverage 93.85% → floor raised 91 → 93; server check 221 + 5 skipped; full eval 400 test plans, detection hashes unchanged) | `server/scripts/evalImport.ts` + `evalImportFacts.ts` (+ test) replace `eval/bridge_rooms.ts`; `eval/truth.py` (vector labels on img_c, + tests); new metrics in `eval/metrics.py` (runs, centre lines, thickness error/spread, opening widths, room matching); `evaluate.py` second table "Import"; `baseline.json/.md` re-saved (strict JSON, NaN → null). Client untouched. |
| P1.2a Clean-up: `CleanupConfig`, walls, ablation | ✅ done 2026-11-29 (AI check 91 tests, coverage 94.31% → floor 93 → 94; test eval below; server/client untouched) | `app/services/wall_cleanup.py` (graph rules + `CleanupConfig`, moved out of `vectorize.py`: same output hash with the old settings, checked on val 400); new rule `collapse_chamfers` (default `chamfer_len=2`); `--cleanup` option in `evaluate.py`; `_detect_unet(img, cleanup)`. Rejected after measuring (deleted): line alignment (−0.007 wall F1, no gain over chamfers), longer spur / fragment limits (no change). Not built: parallel-duplicate merge (the skeleton gives centre lines, so it has nothing to merge on CubiCasa; DXF needs its own face-pair merge in P1.4). |
| P1.2b Clean-up: thickness classes (one thickness per run), openings snapped onto cleaned walls | ✅ done 2026-11-29 (AI check 102 tests, coverage 94.94%; server check 229 + 5 skipped; test eval below) | `app/services/wall_thickness.py` (exterior = faces outside OR in the plan's thick group; one thickness per wall line and class); detection-v1 wall `exterior` (boolean or null; contract, Pydantic, TS types, README); server `services/converter/fitOpenings.ts` (+ test) called by `detectionToCanvas`; eval column "Exterior right"; `--cleanup` takes int / str settings; coverage `precision = 2`. Rejected: one thickness per class for the whole plan (−0.012 wall F1 on val 100). Not done: metre class values (0.25 / 0.12 m): images have no scale yet (decision 3), so they wait for DXF / calibration. |
| P1.3 Targets: tune on val, report on test, save baseline, docs/05 | ✅ done 2026-11-29 | Tuning, test reports and baselines were done inside P1.2a / P1.2b; P1.3 settled the count target with the user (accepted at 63%, see decision 1) and recorded the outcome in `docs/06-roadmap.md` §6. No code change. |
| P1.4 DXF import, server (parse, layers, face-pair merge, units, home-v1, endpoint, tests) | ✅ done 2026-11-29 (server check 253 + 5 skipped; coverage 95.09 / 84.32 / 96.43 / 96.27 → floors raised 93/80/95/95 → 95/84/96/96; prod audit 0) | `services/dxf/{read,summary,build,testing}.ts` + `dxf.test.ts` (18), `types/dxf.d.ts`, `controllers/dxfController.ts`, route in `projectRoutes.ts`, `uploadDxf` + DXF content check in `uploadMiddleware.ts`, `importDxfBody` in `schemas/projects.ts`, integration `tests/integration/dxf.test.ts` (5). Dependency `dxf` 5.3.1. Wall layers capped at 10,000 lines (`DXF_TOO_MANY_LINES`; pairing is quadratic: 6,000 lines ≈ 0.4 s). Not handled yet: polyline bulges (taken as chords), arcs and circles as walls, doors drawn without blocks, nested-block layers (inner entities take the outer INSERT's layer), DWG. NO real CAD export tested (the user has none): fixtures are hand-written DXF text. |
| P1.5 DXF import, client (upload `.dxf`, layer picker, units override, e2e); full DoD | ✅ done 2026-11-29 (client check 224 tests, coverage 99.13 / 93.45 / 99.15 / 99.8, build, e2e 28/28; server check 253 + 5 skipped, coverage 95.1 / 84.32 / 96.43 / 96.27) | Import Floor Plan accepts `.dxf` (button "Next"); `useProjectActions` previewCad / importCad / cancelCad; `components/dashboard/CadLayerModal.tsx` (role per layer, units, plan size in metres); `pages/dashboard/dxfLayers.ts` (+ test); `ImportResult` status `cad` + `ImportBanner`; response schemas `dxfSummaryResponse` / `dxfImportedResponse`; Dashboard tests (4 new), e2e journey + `e2e/two-room-flat.dxf`. Found by the e2e: drawn thicknesses carried float noise (0.0999… m for 100 mm); the import now rounds wall thickness to 0.1 mm and the unit test checks exact values. |
| P1.6 (stretch) OCR | deferred by the user 2026-11-29 (later) | see decision 8 |
| P1.7 (stretch) DWG | not in beta | |

## Findings

- **The eval rooms step was broken by F9 H5**: `Ai-service/eval/bridge_rooms.ts` imported the
  deleted `convertToScene`, and nothing type-checked it. P1.1 moves it into `server/scripts/` (typed,
  linted, unit-tested).
- **True vector geometry exists**: each test plan's `meta.json` has the CubiCasa polygons (walls with
  `External`/interior, doors, windows, rooms with type names) in FULL-image coordinates. `img_c.png`
  = `content_crop(mask.png, pad=0.04)` then resize to ≤1024 px (`D:/TrainXPLOR/xplor.py`
  `export_one`), so the polygons map exactly.
- **Over-count is the vectorizer's**, from the committed `per_plan.csv` (raw detection vs number of
  true wall polygons): unet median 1.54×, 19/400 within ±15%, 56/400 ≥2×; oracle (true mask) 1.48×,
  32/400, 14/400. The unet path skeletonises to centre lines, so "both faces as two walls" is not
  its main cause; `_merge_collinear` joins only at degree-2 nodes, so walls stay cut at every T.
- **User report (2026-11-29): walls not uniform; windows look much larger than the wall in 2D.**
  The 2D editor draws a window exactly its wall's thickness deep (`Openings.tsx` `depth =
  wall.thickness`) and walls at `thickness + 2` stroke, and `rescalePlan` scales both, so the
  drawing itself is consistent. What is real (40 test plans, after the bridge): pieces of one
  straight wall line get different thicknesses (e.g. 5 / 9 / 29 px on one line), since thickness is
  measured per segment; ~6% of windows sit on a piece ≥1.4× thicker than the rest of its line; 13 of
  244 windows are wider than the wall piece they sit on (the bridge splits walls at T-junctions).
  On the stored upload checked (`cmwyladsa…/1795763833012-F1_original.png`) windows fit their walls.
  Fix belongs to P1.2b (one thickness per run, openings fitted to the cleaned wall); P1.1 measures
  it (thickness spread within a run, openings overflowing their wall). If the user sees something
  else, ask for the project or a screenshot.

### P1.1 baseline (400 test plans, 2026-11-29, `eval/baseline.md`)

| | runs / true | run count err | runs within 15% | plans 2×+ | centre F1 | thick err | thick spread | openings not fitting | door / window width err | rooms matched |
|---|---|---|---|---|---|---|---|---|---|---|
| unet | 24.6 / 21.3 | 0.245 | **48.2%** | **9** | 0.917 | 0.182 | **0.146** | 4.0% | 0.071 / 0.115 | 67.1% |
| oracle | 23.2 / 21.3 | 0.146 | 65.8% | 3 | 0.969 | 0.113 | 0.083 | 0.5% | 0.023 / 0.016 | 69.1% |

Against agreed target 1 (≥80% within 15%, 0 plans at 2×): unet 48.2% and 9 plans. The earlier
"1.5× the true count" was per labelled POLYGON; CubiCasa splits one line into several polygons, so
runs are the fair count (true runs 21.3 per plan). Room-type accuracy (23%) is not meaningful yet:
unlabelled rooms are typed by area at the default 40 px/m, not these plans' scale (OCR's job).
Detection columns unchanged (outputSha256 identical to the F8 baseline).

**Where the extra runs come from** (40 test plans after the import: 880 stored runs, 721 true):
191 runs lie on no true wall (73% of them shorter than 4× the plan's median wall thickness: stubs
and specks the pruning misses; the rest furniture, railings, outdoor lines); 90 true runs missed;
31 extra pieces from one true line split into several runs; 14 short diagonal corner chamfers
(skeleton cutting outer corners at 45°); 13 short stubs on true walls. So P1.2a priorities: drop
short pieces not part of the structure (and check whether the bridge's weld/split CREATES some),
remove corner chamfers (Manhattan corner rule), join split lines; long false walls are model errors.

### P1.2a results

Tuned on val (400 plans, unet, chamfer length in × wall thickness):

| setting | within 15% | plans 2×+ | wall F1 | rooms closed | rooms matched |
|---|---|---|---|---|---|
| off | 46% | 11 | 0.946 | 87.5% | 68.5% |
| **2 (default)** | **59%** | **4** | 0.945 | **87.5%** | 68.6% |
| 3 | 61% | 2 | 0.944 | 87.3% | 68.5% |
| 4 | 62% | 2 | 0.943 | 87.3% | 68.5% |

Reported on test (400, against the P1.1 baseline): unet runs within 15% **48.2% → 62.5%**, plans at
2×+ **9 → 3**, run count err 0.245 → 0.162, centre F1 0.917 → 0.918, wall F1 0.947 → 0.945
(−0.002, budget 0.005), door / window F1 unchanged, rooms closed 86.3% → 86.5%, rooms matched 67.1%
→ 67.3%, openings not fitting 4.0% → 3.8%. Oracle (perfect mask): 65.8% → **80.0%** within 15%,
0 plans at 2×. So target 1 (≥80%) is met by the vectorizer on true masks; the remaining gap for
unet is model errors. Saved as `eval/baseline.json`.

How the chamfer rule had to be shaped (each found by drawing the plans that got worse):
1. Collapsing a diagonal to its middle when no walls cross merged two parallel offset lines (a jog);
   axis snapping then moved both off the truth → jogs are SQUARED instead, never merged.
2. Same when the two ends carry walls of the same direction even though a crossing exists → any
   shared direction at both ends = jog.
3. A jog with both directions at both ends must be squared the short way (22 × 2 px step → equal y).
4. A real long diagonal wall at either end: leave the piece (moving the node turned that wall into
   axis-snap range and opened a room).
5. A short diagonal with a free end is dropped only as a spur off a junction; one that continues a
   single wall end stays, because the server's `weldWalls` uses it to close rooms.

Still open after P1.2a (for P1.3 or later): furniture / outdoor lines detected as walls (model
errors); filled blocks (shafts drawn solid) skeletonise into X / Y shapes longer than 2× thickness;
~33% of missed true runs are tiny labelled stubs. Thickness spread unchanged (P1.2b).

### P1.2b results

Tuned on val (exterior signals first measured on val 100: facing outside 79%, thick group 73%,
either 84%; the probe distance then scaled with the wall's thickness, since the measured thickness
runs short of the drawn one). Val 400, chosen setting (run mode, thick ratio 1.5, probe 1.25×):
spread 0.151 → 0.071, exterior right 91.8%, openings not fitting 4.2% → 0.0%, wall F1 −0.001.

Test 400, against the P1.2a baseline (unet): thickness spread **0.147 → 0.067**, exterior right
**91.4%** (target ≥ 90% met), openings not fitting **3.8% → 0.0%**, window width error 0.115 →
0.106, thickness error 0.183 → 0.182, wall F1 0.945 → 0.943, IoU 0.722 → 0.719, door / window F1
and rooms closed unchanged, runs within 15% 62.5% → 63.0%, plans at 2×+ 3 → 4 (thickness feeds
the run grouping; noise level). Saved as `eval/baseline.json`. opencv's output hash changed only
because every wall now carries `"exterior": null`.

**Wall F1 budget:** since the P1.1 baseline wall F1 is 0.947 → 0.943 (−0.004 of the 0.005 allowed
per change; each step stayed within it on its own). Further wall rules should not spend more
without a clear gain.

Found on the way: the coverage floor was never enforced to the decimal (rounded total), fixed with
`precision = 2`.

## Working notes

- Baseline before P1 (eval/baseline.json, 2026-11-23, 400 test plans): unet wall F1 0.947, IoU
  0.726, wall count err vs oracle 0.140, door F1 0.920, window F1 0.883, rooms closed 86.3%.
- Scratch scripts for quick looks live in the session scratchpad (not the repo).
