# Continue P6: suggestions v2 (live handoff)

If a chat runs out of context, the next one starts here. Read `CLAUDE.md`, then
`docs/plans/product-plan.md` §2 and §P6, `docs/plans/continue-p5.md` (roles, styles, restyle),
then this file.

**State (2026-12-03): started. Order fixed by the user: P6, then P8, then P7 ("Do not change this
order please").** Questions answered (below). **P6.0 measure done 2026-12-04** (v1 baseline
below); next: P6.1 scoring.

Method (as in P1 to P5): measure first, change one thing, measure again, report with numbers and
before / after screenshots, stop for review and commit after each step.

## What P6 covers (product-plan §P6)

Minimum: **furniture groups** per room type, suggested and placed as one unit with a one-click
"add group"; **layout scoring** of a deterministic candidate set (walking paths door to door,
clearances, facing, doors and windows kept clear, wall alignment), same scene → same result;
**style-aware picks** (P5's tags); **metrics** on a fixed set of rooms (rule violations, coverage of
essentials), v1 against v2 in the report. Keep the `Recommender` interface; add `rules-v2`.
Stretch: an optimiser over the score, "rearrange this room", learning from what users keep.

## What exists today (read from the code, 2026-12-03)

- **Interface:** `server/services/recommender/types.ts` `Recommender.recommend({ scene, catalog,
  roomId?, limit?, style? }) → RoomSuggestions[]`, each suggestion = one item, role, score, reason,
  placement (position + rotationY), alternatives. Chosen by `env.RECOMMENDER` (`index.ts`), only
  `rules-v1` registered. API: `POST /api/projects/:id/suggestions` (`suggestionController.ts`),
  answer `{ recommender, rooms }`.
- **rules-v1** (`ruleBased.ts`, `rules.ts`, `placement.ts`, `geometry.ts`, 1,100 lines + 300 of
  tests): 39 roles, a kit per room type (weight, count by area, preference). Roles are listed
  anchors-first, so a later role builds on an earlier suggestion (coffee table in front of the
  suggested sofa). Placement takes the **first** spot that fits in a fixed order (walls longest
  first, sliding from the middle; floor spots nearest the centre), no scoring between spots.
  Obstacles = existing furniture boxes + a 0.9 m clear zone each side of every door. Windows are
  ignored. No walking-path check. Score = role weight × share still missing (+0.15 when the anchor
  already exists). Style rank: project style, then `simple` (Kenney), then other styles; no style
  ranks as modern (P5.6).
- **Grouping today is implicit:** the anchors chain makes a living room's list read like a group,
  but each piece is added alone (one undo step each). Restyle (`services/restyle.ts`) reuses the
  roles.
- **Client:** `SuggestionsPanel.tsx` is in the **3D view only** (`Editor3D.tsx`, `useSuggestions`):
  room picker, list, "Add" per item → `usePlacement.addSuggestion` runs one `addItems` command. The
  `addItems` command takes several items, so a group can be one command and one undo step.
- **Rooms to measure on:** 400 labelled test plans + 400 val in `D:/TrainXPLOR/data/processed/`;
  `server/scripts/evalImport.ts` already turns detections into the imported home. Users' projects
  in the main database are not to be used (their data).

## Questions for the user (recommendations given)

1. **What a group is in the panel.** Recommend: per room, the group comes first as one card ("Living
   set: sofa, coffee table, TV stand, TV, rug, floor lamp · Add all", one undo step), the single
   pieces stay below it, addable one by one as today. Alternative: groups only.
2. **Which view.** Today suggestions are in 3D only. Recommend: keep them in 3D for P6 (the 2D
   view gets them later, or in P8 through the AI editor). Alternative: add the panel to 2D too
   (more UI work in this workstream).
3. **Existing furniture.** Recommend: v2 never moves what the user placed; it scores and places only
   the new pieces around it ("rearrange this room" stays stretch). Confirm.
4. **The fixed room set for the metrics.** Recommend: rooms from the labelled test plans (imported
   through the real import, the same way the P1 eval does), plus a few hand-made rooms in the
   tests for the hard cases (narrow room, many doors, L-shape). Not users' projects.
5. **Switching over.** Recommend: `rules-v2` becomes the default once its metrics beat v1 on the
   fixed set; v1 stays selectable with `RECOMMENDER=rules-v1` for comparison. Restyle keeps using
   the shared roles.

## Answers (user, 2026-12-03)

1. **Group + singles:** the group comes first as one card with "Add all" (one undo step); the
   single pieces stay below it, addable one by one.
2. **3D and 2D:** the suggestions panel goes into the 2D view too (in this workstream).
3. **Never move existing furniture:** v2 places only new pieces around it; "rearrange" stays
   stretch.
4. **Metrics on the labelled test plans** (through the real import) plus hand-made hard rooms in
   the tests; not users' projects. **v2 becomes the default once it beats v1**; v1 stays
   selectable with `RECOMMENDER=rules-v1`.

## Steps (each ends in a stop for review and commit)

| Step | Status | What |
|---|---|---|
| P6.0 Measure | ✅ done 2026-12-04 (see "P6.0 results") | metrics script on the fixed room set: coverage of essentials, overlaps, blocked doors / windows, missing clearances, unreachable spots; v1 baseline numbers |
| P6.1 Scoring | not started | candidate set per piece + layout score (paths, clearances, facing, openings, wall alignment); deterministic; v2 single pieces |
| P6.2 Groups | not started | groups per room type placed as one unit; API answer carries groups |
| P6.3 Panel | not started | group card + "Add all" (one `addItems`, one undo) above the single pieces; the panel in 2D as well as 3D (answers 1, 2) |
| P6.4 Done | not started | v1 vs v2 metrics, e2e, full DoD, docs |

## P6.0 results (2026-12-04)

Built (the yardstick every recommender is measured with; nothing in the app changed):
- **Room set:** `Ai-service/eval/export_rooms.py` (pure part `eval/rooms.py`, tested) exports the
  400 labelled **test** plans: the ORACLE detection (the vectorizer on the true mask: no model,
  no GPU, the same walls every run), the named indoor rooms and the true door widths
  (`eval/results/rooms.json`, 3.6 MB, not committed: the dataset's plans).
- **Eval:** `npm run eval:suggestions -- ../Ai-service/eval/results/rooms.json` (server,
  `scripts/evalSuggestions.ts`; pure parts `scripts/evalSuggestionsFacts.ts`, tested). Each plan
  goes through the real import at a scale set by its median door (= 0.9 m; the plans state
  none), gets a label per named room (largest first, so a living room merged with its hall is
  named living), default style modern; then every suggestion (limit 20 per room, more than the
  panel's 8, so whole kits count) is added one `addItems` at a time through `applyHomeCommand`,
  as the editor does. The summary is compared with the committed
  `scripts/suggestions-baseline.json`; `--save-baseline` replaces it.
- **Metrics:** `services/recommender/layoutMetrics.ts` (tested): essentials per room type
  (bed; sofa; fridge + stove + sink; toilet + basin; table + chairs; desk + chair), refused adds,
  conflicts, a door's 0.6 m zone each side, a window's 0.3 m zone (pieces more than 0.1 m over
  the sill), clearance per role (front 0.4–0.7 m, a bed's long side 0.5 m, behind a dining chair
  0.4 m; partner pieces allowed: the chair at the desk, the coffee table at the sofa, the lamp on
  the nightstand), doors a walker could pass before and can't after, pieces cut off from the
  main walkable floor (the `@xplor/home` walker, radius 0.25 m, on a 0.1 m grid; access from the
  front middle or past either front corner), sofa ↔ TV facing within 30°. Each problem is
  listed with its piece and role, totalled per role.

**v1 baseline** (399 plans, 1 skipped: no doors; 3,123 rooms with essentials; 19,299 pieces
offered, 21 refused by the rules; ~0.55 s per plan):

| essentials | rooms complete | conflicts | doors blocked | windows blocked | clearance missed | cut off | doors cut | sofa ↔ TV facing |
|---|---|---|---|---|---|---|---|---|
| 87.2% | 84.4% | 0 | 0.0% | 48.9% | 47.5% | 34.4% | 0.3% | 41.8% |

Per role (share of that role's pieces; the worst):

| role | pieces | blocks a window | clearance missed | cut off |
|---|---|---|---|---|
| desk | 584 | 1% | 80% | 29% |
| bathtub | 110 | 0% | 81% | 22% |
| toilet | 1,116 | 0% | 66% | 22% |
| wardrobe | 1,017 | 29% | 65% | 29% |
| washer | 202 | 0% | 59% | 28% |
| basin | 960 | 0% | 56% | 25% |
| stove / fridge | 144 / 145 | 33% / 32% | 54% / 51% | 35% / 39% |
| bed | 919 | 27% | 41% | 25% |
| armchair / bookcase | 613 / 612 | 37% / 37% | 13% / 24% | 14% / 14% |
| sofa | 618 | 0% | 13% | 11% |

Read: v1 keeps doorways clear (its own 0.9 m door zone) and never collides, but it takes the
FIRST spot that fits, so tall pieces go under windows, pieces face each other at arm's length
(a desk facing the bed, a toilet facing the basin) and small rooms fill until a third of the
pieces can't be walked to. These are what P6.1's scoring targets.

Checks: server `npm run check` 351 passed + 5 skipped / 49 files (P5.6: 334 + 5 / 47);
coverage 95.74 / 85.88 / 97.01 / 96.82 (floors 95 / 84 / 96 / 96; `layoutMetrics.ts` 98.51 /
90.14 / 100 / 100); AI service `scripts/check.py` 104 passed, coverage 94.96% (floor 94). The
eval itself: 400 plans exported, 399 measured, ~4 min. Not run: client checks, build and e2e
(no client code changed); `db:check-migrations` (no schema change).

Findings:
- The import merges rooms that no wall separates (living + hall + kitchen + dining in an open
  plan): one room, one type (its biggest label's), so open-plan kitchens and dining areas are
  rare in the set (145 fridges over 399 plans).
- An exterior door's outside isn't walked (only the rooms are), so only inner doors count in
  "doors cut".
- A pendant hanging lower than 1.8 m blocks the walker (P3's rule, head height): the ring
  around a pendant is not walkable. Real, not a metric bug.
