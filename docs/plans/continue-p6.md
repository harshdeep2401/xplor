# Continue P6: suggestions v2 (live handoff)

If a chat runs out of context, the next one starts here. Read `CLAUDE.md`, then
`docs/plans/product-plan.md` §2 and §P6, `docs/plans/continue-p5.md` (roles, styles, restyle),
then this file.

**State (2026-12-03): started. Order fixed by the user: P6, then P8, then P7 ("Do not change this
order please").** Questions answered (below). **P6.0 measure done 2026-12-04** (v1 baseline
below); **P6.1 scoring done 2026-12-04** (`rules-v2` beats v1 on every metric, see "P6.1
results"); **P6.2 groups done 2026-12-04** (see "P6.2 results"); **P6.3 panel done
2026-12-04** (see "P6.3 results"); **P6.4 done 2026-12-04** (see "P6.4 results"): v2 is
the default, suggestions run on a worker thread. **P6 minimum done**; next is P8 (the user's order).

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
| P6.1 Scoring | ✅ done 2026-12-04 (see "P6.1 results") | candidate set per piece + layout score (paths, clearances, facing, openings, wall alignment); deterministic; v2 single pieces |
| P6.2 Groups | ✅ done 2026-12-04 (see "P6.2 results") | groups per room type placed as one unit; API answer carries groups |
| P6.3 Panel | ✅ done 2026-12-04 (see "P6.3 results") | group card + "Add all" (one `addItems`, one undo) above the single pieces; the panel in 2D as well as 3D (answers 1, 2) |
| P6.4 Done | ✅ done 2026-12-04 (see "P6.4 results") | v1 vs v2 metrics, v2 the default, style share measured, suggestions on a worker thread, e2e, full DoD, docs |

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

## P6.1 results (2026-12-04)

Built:
- `ruleBased.ts` takes a **placer**: `rulesRecommender(name, placer)`. `rules-v1` =
  `firstFitPlacer` (unchanged: its numbers and tests are the same), `rules-v2` =
  `scoredPlacer` (`scoredPlacement.ts`), selectable with `RECOMMENDER=rules-v2`. v1 stays the
  default until P6.4 (the user's answer: v2 becomes the default once it beats v1, measured at
  the end of P6).
- **Candidates:** every wall spot (each edge, 0.1 m steps), every anchored spot, up to 200 floor
  spots for middle pieces (both orientations). **Cost** per spot: a broken rule = 1 (hides a
  window, counting what will stand on it: a lamp on a nightstand, a TV on its stand; misses its
  own free floor (`NEEDS`, the yardstick's depths + 0.1 m, kept separate from
  `layoutMetrics.ts` on purpose); covers another piece's free floor unless it belongs there; a
  TV stand and sofa not within 30° of facing), plus preferences (facing angle, 2.2 m of floor
  in front of a sofa). **Walk check** on the best 40 spots: a walk grid of the room (walker
  radius 0.25 m, 0.1 m cells) must keep as many doors on the room's main floor and every piece
  that was reachable reachable, including the new one. **Lookahead:** the spot must leave one
  spot for each must-have still to come (those that fit now).
- **Must-haves** are explicit: `mustHave` on the kit entries that are the room's essentials
  (bed; sofa; fridge, stove, sink; toilet, basin; dining table + chairs; office desk + chair).
  With no clean spot in any variant, a must-have takes the least bad spot (leaving room,
  then walkable, then cheapest); any other piece is left out (a designer wouldn't cram it).
- Eval runs both recommenders; `scripts/suggestions-baseline.json` now holds both summaries.

**v1 vs v2** (399 plans, the same rooms and yardstick as P6.0):

| | essentials | rooms complete | conflicts | doors blocked | windows blocked | clearance missed | cut off | doors cut | sofa ↔ TV facing | pieces | s / plan |
|---|---|---|---|---|---|---|---|---|---|---|---|
| rules-v1 | 87.2% | 84.4% | 0 | 0.0% | 48.9% | 47.5% | 34.4% | 0.3% | 41.8% | 19,278 | 0.52 |
| rules-v2 | **88.0%** | **85.7%** | 0 | 0.0% | **0.1%** | **11.6%** | **12.6%** | **0.1%** | **100%** | 17,314 | 1.03 |

Per role (v1 → v2, share of the role's pieces): wardrobe clearance 65% → 5%, cut off 29% → 9%;
desk clearance 80% → 5%; toilet clearance 66% → 30%; basin 56% → 19%; bed window 27% → 0%,
clearance 41% → 12%; fridge / stove clearance 51% / 54% → 8% / 6%.

Findings:
- **10% fewer pieces:** optional pieces with no clean spot are left out. The biggest drops:
  bathtubs 110 → 32 (in small bathrooms the tub has no free floor in front), desks in
  bedrooms 584 → 194, TV stands 609 → 410 (no wall facing the sofa within 30°), dining tables in
  kitchens 121 → 66. Essentials are not affected (they're must-haves).
- **Lookahead mattered:** without it v2 lost 0.9 points of essentials (a toilet in the middle
  of the only wall the basin fit on, in 2.6–4.2 m² bathrooms). It must ignore must-haves that
  don't fit at all (a shower too big for the room), or no spot ever "leaves room".
- Bathrooms remain the worst rooms (toilet 30%, basin 19% clearance missed): many are too
  small for both fixtures with 0.6 m in front; they're must-haves, so they're placed anyway.
- v2 sometimes picks a variant from another style when the home style's piece has no clean
  spot (a classic pedestal basin in a modern home): clean placement first, then style. P6.2 or
  P6.4 may want to weigh this.
- Speed: ~1 s per plan for every room at limit 20 (the API's single-room request is far less).
- One piece per role per request (as v1): a dining room gets one chair, not the kit's 4–6.
  The whole set is P6.2's group.
- A per-room check over all 399 plans: no room where v1 places an essential and v2 doesn't.

Checks: server `npm run check` 360 passed + 5 skipped / 50 files, then with the last 2 tests
362 + 5 (coverage run); coverage 96.23 / 86.37 / 97.61 / 97.48 (floors 95 / 85 / 97 / 96;
`scoredPlacement.ts` 95.54 / 84.41 / 98.21 / 97.3); lint, format and typecheck clean after the
last change. The eval: 400 plans, 399 measured, both recommenders ~7 min. Not run: client
checks, build and e2e (no client code changed; the API answer's shape is unchanged);
`db:check-migrations` (no schema change); no screenshots (nothing visible changed: v2 is not
the default yet; the picture comparison belongs with P6.3's panel).

## P6.2 results (2026-12-04)

Built:
- **API:** each room's answer carries `groups` (best first, not cut by `limit`) above its
  `suggestions`: `{ id, label, reason, score, pieces }`, `pieces` being ordinary suggestions
  (`types.ts` `SuggestionGroup`). The client's schema ignores the field until P6.3.
- **Groups** (`rules.ts` `GROUPS`): bedroom set (bed, nightstands, a table lamp on each,
  wardrobe), living set (sofa, coffee table, TV stand, TV, rug, floor lamp), kitchen fittings
  (fridge, stove, sink, counter cabinets, hood, wall cabinets) + dining corner (table, chairs;
  kitchens of 12 m² and up), dining set (table, 4 or 6 chairs, ceiling light), bathroom
  fittings (toilet, basin, bath or shower, mirror), workspace (desk, chair, monitor, keyboard,
  lamp), entry set (console, coat stand, doormat). Unlike the singles (one per role), a group
  has as many of each role as the room wants.
- **Placement** (`ruleBased.ts`): `recommendRoom` now shares one `placeOne` between the singles
  pass (unchanged: v1 and v2 single numbers are identical to P6.1, field for field) and a group
  pass in a space of its own, in kit order (anchors first), with the same placer. A repeated role
  tries the first piece's item first (matching nightstands, one chair model). Only the first
  piece of a must-have role is a must-have (a sixth chair is optional). A group is offered with
  ≥ 2 pieces and no must-have left out; existing pieces are not repeated and anchor the rest
  (a living set round the user's own sofa). Both recommenders offer groups.
- **Eval:** a `groups` mode (`furnish(…, 'groups')`): each room's groups are added with one
  `addItems` each (refused whole if one piece breaks a rule), then the recommender is asked
  again and the remaining single pieces are added, as the panel will work. Rows `… groups`;
  `scripts/suggestions-baseline.json` now holds the four summaries.

**Singles vs groups + singles** (399 plans):

| | essentials | rooms complete | conflicts | doors blocked | windows blocked | clearance missed | cut off | doors cut | facing | pieces | refused | s / plan |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rules-v1 | 87.2% | 84.4% | 0 | 0.0% | 48.9% | 47.5% | 34.4% | 0.3% | 41.8% | 19,278 | 21 | 0.59 |
| rules-v1 groups | 87.2% | 84.4% | 0 | 0.0% | 51.3% | 47.0% | 38.1% | 0.3% | 41.8% | 21,307 | 81 | 0.71 |
| rules-v2 | 88.0% | 85.7% | 0 | 0.0% | 0.1% | 11.6% | 12.6% | 0.1% | 100% | 17,314 | 15 | 1.60 |
| rules-v2 groups | 88.0% | 85.7% | 0 | 0.0% | 0.1% | 11.4% | 13.4% | 0.1% | 100% | 19,185 | 47 | 2.21 |

Read: with v2, "Add all" then the singles furnishes rooms more fully (+1,871 pieces: the
second nightstand and lamp, the dining chairs for the table, 383 counter cabinets instead of
119) at the same layout quality; v1's groups make its problems worse (more pieces, first fit).

Findings:
- **"Groups only" is not a fair measure:** a first run added groups alone and lost 3.6
  points of essentials (84.4%): a toilet-only WC has a one-piece "group" (not offered), and
  desks in bedrooms belong to no group. With the singles after it (the real panel) nothing is
  lost. The eval measures that.
- **Fewer dining tables in kitchens (66 → 39):** the dining corner is placed after the full
  fittings (3 counter cabinets, not 1), so less floor is left for it. Honest: the singles
  pass places the table with only one cabinet in the room.
- **More refused pieces (15 → 47 with v2):** a group is refused whole when one piece breaks a
  home rule (`applyHomeCommand`), so the 47 count every piece of a refused group. 14 plans
  have a refusal; in a sample of 6, two were a kitchen's dining corner refused because a
  table or chair "would be inside a wall" (the placer's room polygon and the home's wall
  check disagree there, as with v1's and v2's few refused singles); the other four refusals
  were singles. To look into before P6.3's "Add all" ships (it should never fail).
- **Speed:** every call now places the room twice (singles + groups): ~1.6 s per plan for all
  rooms at limit 20 (P6.1: ~1.0 s); the groups mode asks twice (~2.2 s). The API's single-room
  request is far less.

Checks: server `npm run check` 373 passed + 5 skipped / 51 files (P6.1: 362 + 5 / 50);
coverage 96.46 / 86.92 / 97.80 / 97.67 (P6.1: 96.23 / 86.37 / 97.61 / 97.48; floors 95 / 85 /
97 / 96; `ruleBased.ts` 98.08 / 87.95 / 100 / 99.41). The eval: 400 plans, 399 measured, four
runs each. Not run: client checks, build and e2e (no client code changed; the client's
schema drops the new `groups` field); `db:check-migrations` (no schema change); no screenshots
(nothing visible changes until P6.3's panel).

## P6.3 results (2026-12-04)

Built:
- **Walls inside a room first** (P6.2's open finding: "Add all" must never fail). A diagnostic
  over the 399 plans showed every refusal, set or single, v1 or v2, was the home's "would be
  inside a wall" against a wall reaching into the room (a half wall, a stub the room's outline
  runs across): the placers keep pieces off the outline only. Such walls
  (`ruleBased.ts` `reachesInto`) are now obstacles, as the solid pieces the home's own rule
  gives (`wallBoxes` over `@xplor/home` `wallSolids`: around doors, below a sill, above a
  head), so they also block v2's walk grid. Test: a half wall in a living room, a bedroom and a
  kitchen, both recommenders, groups and singles (fails without the fix: "Modern sofa in the
  wall").
- **Panel** (`components/Editor/SuggestionsPanel.tsx`): per room, its groups first as cards
  (label, what's in it, a picture of each different piece, "Add all"), then "Single pieces",
  each with "Add" as before. While a new answer loads nothing can be added (stale spots).
- **One command:** both views add through `useAddFurniture().addSuggestions(pieces)` (shared,
  `pages/home/`): every piece on the recommender's spot, ONE `addItems` (one undo step; the
  rules take all or none), the first piece (the set's anchor) selected. `usePlacement`'s
  single-piece add is gone (it used the same path).
- **2D too** (answer 2): `useSuggestions` moved to `pages/home/`; in 2D the panel is at the
  top of the right sidebar (widened 200 → 264 px), above properties / shortcuts, hidden
  while measuring or calibrating.
- Client schema reads `groups` (default `[]`).

**Eval with the wall fix** (399 plans; in brackets: P6.2):

| | refused | pieces | essentials | rooms complete | windows blocked | clearance missed | cut off | doors cut | facing |
|---|---|---|---|---|---|---|---|---|---|
| rules-v1 | **0** (21) | 19,297 (19,278) | 87.2% | 84.4% | 48.9% | 47.5% | 34.5% (34.4%) | 0.3% | 41.8% |
| rules-v1 groups | **0** (81) | 21,347 (21,307) | 87.2% | 84.4% | 51.3% | 46.9% (47.0%) | 38.3% (38.1%) | 0.3% | 41.8% |
| rules-v2 | **0** (15) | 17,329 (17,314) | 88.0% | 85.7% | 0.1% | 11.5% (11.6%) | 12.6% | 0.1% | 100% |
| rules-v2 groups | **0** (47) | 19,210 (19,185) | 88.0% | 85.7% | 0.1% | 11.3% (11.4%) | 13.3% (13.4%) | 0.1% | 100% |

Conflicts and blocked doors stay 0. `scripts/suggestions-baseline.json` saved with these.
Speed (1.9 s / 2.5 s per plan for v2 / v2 groups) was measured while e2e and the server check
ran on the same PC: not comparable with P6.2's 1.6 / 2.2 s.

Screenshots (before / after "Add all", 2D bedroom and 3D living room, from a Playwright run;
not committed): the set card above the singles; after "Add all" the card is gone, the six
pieces are in, one Undo takes them all back.

Findings:
- In 2D the sidebar is narrow: long names are cut (full name on hover).
- After "Add all" the next answer has no card for that set (its pieces exist; a set needs ≥ 2
  new pieces), so the panel shows the room's remaining singles.

Checks: server `npm run check` 375 passed + 5 skipped / 51 files (P6.2: 373 + 5); coverage
96.61 / 87.01 / 97.82 / 97.77 (P6.2: 96.46 / 86.92 / 97.80 / 97.67; `ruleBased.ts` 98.32 /
86.17 / 100 / 99.48); client `npm run check` 340 passed / 52 files, lint, format, typecheck
clean; client `npm run build` OK; `npm run e2e` 37 passed (new `e2e/suggestions.spec.ts`: a
bedroom set in 2D and a living set in 3D, each added with one click, in its room, no
conflict, gone with one Undo). Not run: `db:check-migrations` (no schema change); the AI
service checks (nothing there changed).

## P6.4 results (2026-12-04)

Built:
- **v2 is the default** (the user's answer 4: it beats v1 on every layout metric).
  `services/recommender/registry.ts` holds the recommenders and `DEFAULT_RECOMMENDER`
  (rules-v2); `RECOMMENDER=rules-v1` brings v1 back; an unknown name falls back to v2.
- **Style share in the eval** (§P6 minimum 3, "style-aware picks"): pieces in the home's
  style, and in another style (neither it nor the simple kit). It showed v2 at 58.8% in style
  against v1's 68.5%. Per role, the biggest cause was the ceiling light: 0% in style with v2.
  The modern pendant is 0.95 m long, so on a 2.7 m ceiling it hangs to ~1.75 m, under the
  walker's 1.8 m head height; v2 refused it everywhere and took the Kenney lamp. Now a light
  that would hang into head height hangs **centred over a dining table, coffee table or bed**
  (and only if it takes no walkable floor); in-style ceiling lights 0% → 43% (first 100 plans).
- **The user's answer (2026-12-04): clean layout before style.** The rest of the gap is v2
  taking a simple-kit piece when the home's piece has no clean spot (first 100 plans, v1 → v2
  in style: wardrobe 92% → 80%, TV stand 91% → 64%, basin 81% → 62%). Kept as is.
- **Speed.** Timing one whole-home request (as the panel asks) on the first 100 test plans
  showed v2 at p50 650 ms, p95 2.2 s, **worst 22.6 s** (v1: 146 / 461 / 811 ms). The worst was
  one 5.9 × 6.8 m kitchen with a 17-point outline: the lookahead worked out every later
  must-have's spots again for each of 40 spots. It now lists them once per placement and only
  re-checks in full when the new piece covers them all (exact: the eval's layout numbers are
  identical before and after): 23.9 s → 3.3 s for that kitchen. After it: p50 569 ms, p95
  2.1 s, worst 5.9 s (a 19 × 11 m open plan with a 35-point outline, 4.6 s for that room).
- **Suggestions on a worker thread** (the user's choice, 2026-12-04, over "speed up v2 itself"
  and "ship as is"). `thread.ts` `recommendOffThread`: one long-lived worker (`worker.ts`,
  `--import tsx`, unref'd), asks answered in turn; past 30 s or if the worker dies, a 503
  `SUGGESTIONS_UNAVAILABLE` and a new worker on the next ask. The controller awaits it.
  Measured on the 6.2 s plan: on the main thread the API is stalled the whole 6.2 s; on the
  worker the main thread's longest pause was 16 ms (the ask took 6.7 s).

**v1 vs v2, final** (399 plans; the same rooms and yardstick as P6.0):

| | essentials | rooms complete | refused | conflicts | doors blocked | windows blocked | clearance missed | cut off | doors cut | facing | in style | other style | pieces |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rules-v1 | 87.2% | 84.5% | 0 | 0 | 0.0% | 48.9% | 47.5% | 34.5% | 0.3% | 41.9% | **68.5%** | 1.1% | 19,300 |
| rules-v1 groups | 87.2% | 84.5% | 0 | 0 | 0.0% | 51.3% | 47.0% | 38.4% | 0.3% | 41.9% | 66.6% | 1.1% | 21,349 |
| rules-v2 | **88.1%** | **85.8%** | 0 | 0 | 0.0% | **0.1%** | **11.5%** | **12.7%** | **0.1%** | **100%** | 62.5% | 2.3% | 17,336 |
| rules-v2 groups | **88.1%** | **85.8%** | 0 | 0 | 0.0% | **0.1%** | **11.3%** | 13.3% | **0.1%** | **100%** | 59.9% | 2.0% | 19,214 |

`scripts/suggestions-baseline.json` saved from this run. Eval time per plan for v2: 1.8 s →
1.25 s (singles), 2.5 s → 1.9 s (groups mode).

Findings:
- **Not my change, in the working tree:** `shared/home/src/legacy.ts` and
  `server/services/home.ts` were changed at 10:47 (imports no longer keep zero-length walls).
  They move v1 by 3 pieces (19,297 → 19,300) and v2 by 7; every number above includes them.
- The open-plan rooms the import merges (a 19 × 11 m "dining" room) are the slow ones: v2's
  floor spots scan a 0.1 m grid over the whole room for each variant (8 dining-table variants,
  none clean, in both the singles and the groups pass). Faster for those is possible (fewer
  spots past a size) but changes placements: not done.
- e2e `account.spec.ts` "forgot password" failed once (`/me` answered 500 instead of 401)
  while the eval ran on the same PC; it passed when re-run alone (6 / 6). Not related to
  suggestions; the server log isn't in the e2e output, so the cause isn't known.
- A worker thread on Node 22 (the Dockerfile's version) is not tested here (the PC runs
  Node 24); `--import tsx` in a worker's `execArgv` is supported on 22, but check it on the
  first deploy.

Checks: server typecheck, contracts, lint, format and tests 381 passed + 5 skipped / 53 files
(P6.3: 375 + 5 / 51); coverage 96.55 / 86.97 / 97.75 / 97.79 (P6.3: 96.61 / 87.01 / 97.82 /
97.77; floors 95 / 85 / 97 / 96; `thread.ts` 94.73 / 85.71 / 88.88 / 100, `registry.ts` 100;
`worker.ts` excluded: it runs in its own thread, its work is `registry.ts` `answer`); client
`npm run check` 340 passed / 52 files, lint, format, typecheck clean, `npm run build` OK (run
earlier the same day; no client code changed in P6.4); `npm run e2e` 37 passed (with v2 the
default and the worker thread). The eval: 400 plans, 399 measured, four runs. Not run:
`db:check-migrations` (no schema change); AI service checks (nothing there changed).
