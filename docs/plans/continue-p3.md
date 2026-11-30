# Continue P3: 3D walkthrough (live handoff)

If a chat runs out of context, the next one starts here. Read `CLAUDE.md`, then
`docs/plans/product-plan.md` §2 and §P3, `docs/plans/continue-p2.md` (method, look decisions), then
this file.

**State: P3 minimum DONE 2026-11-30 (P3.0 to P3.5) and closed by the user. Stretch (P3.6
touch, P3.7 guided tour) not planned. Next: P5, live handoff `docs/plans/continue-p5.md`.**

Method (as in P1 / P2): measure first, change one thing, measure again, report with numbers and
before / after screenshots, stop for review and commit after each step.

## What P3 covers (product-plan §P3)

Minimum: view modes in the 3D editor: **Edit** (today's orbit), **Walk** (first person, keyboard +
mouse with pointer lock, eye 1.6 m, collision with walls and furniture, through door openings),
**Dollhouse** (orbit from above, ceilings hidden, walls toward the camera hidden); the navbar's "VR
Preview" becomes **"Walk through"**. Added by the user: **P3.0, place furniture in the 2D view**.
Stretch: guided tour, touch controls, WebXR later on the same walk mode.

## Answers (user, 2026-11-30)

1. Controls: WASD + arrows, mouse look with pointer lock (click the view to start, Esc releases),
   Shift faster; mouse drag looks around where pointer lock is unavailable. Touch later (P3.6).
2. Eye 1.6 m fixed (no crouch / jump), 1.4 m/s walk, 2.8 m/s with Shift, body radius 0.25 m (fits
   a 0.7 m door), no head bob.
3. Dollhouse cutaway: **option C for now**: walls facing the camera are HIDDEN (with their doors and
   windows), recomputed when the camera crosses a direction sector. Not a stub (B) or one cut height
   (A).
4. Ceilings cast sun shadows **in walk mode only** (sun enters through windows); edit and dollhouse
   keep today's light. If walk mode gets too dark, raise the ceilings' faint glow rather than drop
   the shadows.
5. "VR Preview" is renamed **"Walk through"** and enters walk mode at `walkStart`.
6. Furniture **blocks walking** (flat items such as rugs don't). **Dollhouse is editable** (select +
   handles as in Edit). Walk mode is view-only plus undo. The project always opens in Edit; the
   mode is not stored.
7. Placing furniture in 2D: **its own step P3.0, done first.**

## What the editors do today (read from the code, 2026-11-30)

- **Camera / controls** (`components/Editor/EditorCanvas.tsx`): perspective camera, fov 50, framed
  once on the editing area; drei `OrbitControls makeDefault` around the area centre, disabled while
  the `TransformControls` handles are dragged. No pointer lock, no keyboard movement
  (`useSceneShortcuts`: delete, undo, transform mode).
- **Frames on demand** (P2.5): `frameloop="demand"`; `HomeScene.onChange` → `invalidate()`; shadow
  maps redrawn only when `HomeScene.version()` moves. Anything that moves on its own must
  `invalidate()` every frame while it runs. e2e asserts 0 frames in an idle second.
- **Ceilings and fixtures are decor** (P2.4): ceilings are one merged mesh at the tallest wall's
  height facing down; door / window parts merged across the level by part (4 draw calls); never
  picked. Ceilings and glass cast no shadow. The door leaf stands open at 90° into the room
  (`editor/scene/fixtures.ts`). Option C needs fixtures grouped by wall (or per wall side) so a
  hidden wall takes its door / window with it.
- **Picking** (`editor/scene/pick.ts`): raycast of non-decor pickables on pointer-down;
  `floorPoint` for drops.
- **Boundaries (checked 2026-11-30):** every item has a solid in `@xplor/home` `solids.ts`
  (`itemSolid`: its own `baseSize` × `scale`, rotated, with bottom / top heights; items under
  `FLAT_HEIGHT` 0.05 m never block). Walls: `wallSolids` (door gaps open from 0 to the head,
  windows solid below the sill). `levelConflicts` (`describe.ts`) flags item-in-wall, items
  overlapping (footprints AND heights overlap, 1 cm tolerance) and items outside every room;
  `applyHomeCommand` refuses any command that creates a NEW one, in 2D and 3D alike. The 2D view
  draws each item's footprint, red when in a conflict, and a drag stops at the last allowed spot.
  Limit: boundaries are boxes, not the model's shape (an L-sofa blocks its whole box).
- **2D view cannot add furniture** (F9 known limit). 3D adds through `pages/editor3d/usePlacement.ts`:
  catalog list `components/Editor/AssetList.tsx` (drag payload `ASSET_DRAG_TYPE`), size from the
  asset's `dimensions` or the GLB (`modelBaseSize`), `freeSpotNear(doc, clampToArea(at), …)` →
  `addItems` command. 2D files: `components/Editor2D/` (`PlanStage`, `ToolPalette`,
  `PropertiesSidebar`, `shapes/`), `pages/editor2d/` (`planView.ts` metres ↔ board px,
  `usePlanPointer`, `useSelection`).
- **Test hook** (`components/Editor/SceneProbe.tsx`, `VITE_E2E=1` only):
  `window.__xplor3d.setCamera / whenReady / stats / orbit / frames`; fixed scene
  `e2e/realismScene.ts` with presets `overview`, `living`, `window`.
- **Look / budget**: `e2e/look3d.spec.ts` (baselines, 0.2% tolerance, ≤ 300 draw calls / ≤ 500k
  triangles, idle frames 0); `npm run perf:3d`, `npm run perf:stability`.
- **"VR Preview"** (`components/Editor/Navbar.tsx`, 3D navbar only) shows a "coming later" toast.

## Steps (each ends in a stop for review and commit)

| Step | Status | What |
|---|---|---|
| P3.0 Place furniture in 2D | ✅ done 2026-11-30 (see "P3.0 results") | catalog in the 2D sidebar, click / drag to place, same rules as 3D |
| P3.1 Walk logic (pure) + baseline at eye level | ✅ done 2026-11-30 (see "P3.1 results") | `@xplor/home` `walk.ts`; perf route through the doors |
| P3.2 Walk mode (keyboard + mouse) | ✅ done 2026-11-30 (see "P3.2 results") | mode switch, controls, collision, room name, exit |
| P3.3 Walk-mode look | ✅ done 2026-11-30 (see "P3.3 results") | ceiling sun shadows in walk mode, near plane / fov |
| P3.4 Dollhouse view | ✅ done 2026-11-30 (see "P3.4 results") | ceilings hidden, camera-facing walls hidden (C), editable |
| P3.5 "Walk through" button, performance, done | ✅ done 2026-11-30 (see "P3.5 results") | budget per mode, full DoD, docs |
| P3.6 (stretch) touch controls | not planned yet | joystick + drag to look |
| P3.7 (stretch) guided tour | not planned yet | door graph in `@xplor/home` |

### P3.0 Place furniture in the 2D view

- Share the placing logic: move what is view-independent out of `pages/editor3d/usePlacement.ts`
  (size from catalog `dimensions` or the GLB, `modelItem`, `freeSpotNear` + `clampToArea`, the
  `addItems` dispatch and the rejection toast) into a shared hook / pure module (e.g.
  `pages/home/` or `editor/`), used by both views. No new document rules: `addItems` already
  refuses overlaps, walls and outside-the-area.
- 2D sidebar: a "Furniture" panel with the same catalog list and search (`AssetList`, reused).
  Click an item → placed at the free spot nearest the view's centre; drag it onto the plan → placed
  at the free spot nearest the drop point (`planView.ts` board px → metres). The new item is
  selected, so it can be moved / turned at once.
- The 2D footprint needs the item's size before the GLB loads: catalog `dimensions` first, GLB
  only as a fallback (as in 3D).
- Tests: the shared logic as pure / hook tests (free spot, refusal when no room, size source);
  component test for the 2D panel (RTL + MSW `/assets`); e2e journey: in 2D place two different
  beds (different boundaries), try to drag one into the other (stops at the boundary, no conflict
  stored), switch to 3D and see both, reload and they are still there. 3D placing tests stay green.
- Open in the step if it comes up (ASK USER): whether to also add primitives / lights from 2D
  (recommend furniture only for now).

### P3.1 Walk logic in `@xplor/home` + baseline (no UI change)

- `walk.ts` (pure): obstacles = `wallSolids` + solid items overlapping the body's height range;
  `moveWalker(obstacles, from, delta, radius)` collide-and-slide with sub-steps (no tunnelling);
  `walkStart(level)` = just inside a door on an exterior wall facing in, else the largest room's
  centre at a free spot, else the area centre; `roomAt(point)`. Move the open door leaf's position
  rule into `@xplor/home` so the 3D fixture and collision share it (the leaf blocks).
- Tests: wall blocks, slide along at an angle, pass every realism-scene door, a 0.7 m door passes,
  windows don't, sofa blocks / rug doesn't, curved wall, large step can't tunnel, no-room plan
  still gives a start.
- Baseline: a `perf:3d` eye-level route living room → door d1 → bedroom (fps, draw calls).

### P3.2 Walk mode

- Edit / Walk / Dollhouse switch over the canvas (beside Quality). drei `PointerLockControls`,
  WASD / arrows, Shift; mouse-drag look fallback; frames requested only while moving; selection and
  handles off; undo works; a small room-name label; leaving restores the orbit camera.
- Test hook: `setMode`, `walk(keys, ms)` replaying moves with a fixed time step. e2e: through a door
  and back, into a wall (stops at its face), one real-keyboard smoke check. Baselines `walk-living`,
  `walk-doorway`; budget and idle frames in walk mode; `perf:3d` walk route vs P3.1.

### P3.3 Walk-mode look

- Ceilings cast sun shadows in walk mode only (answer 4); near plane 0.05 m, first-person fov.
  Before / after screenshots and brightness numbers; re-baseline on purpose.

### P3.4 Dollhouse

- Ceilings hidden; walls whose outside faces the camera hidden with their doors / windows (answer
  3, option C), from a pure tested rule in `editor/scene/` (camera direction sector → hidden wall
  ids); fixtures grouped by wall; shadows redrawn only when the hidden set changes. Editing as in
  Edit. Baselines `dollhouse` from two sides; draw-call budget; e2e select-and-move in dollhouse.

### P3.5 Entry point and done

- Navbar "VR Preview" → "Walk through" (enters walk mode). Budget table per mode (Edit / Walk /
  Dollhouse × High / Low). Full DoD: client `check`, `build`, `e2e`; `@xplor/home` `check`; server
  `check`; `perf:stability` twice; docs/05, product-plan, `CLAUDE.md` known-limits line, this file.

## P3.0 results (2026-11-30)

Built:
- `editor/placing/placing.ts` (+ test): the view-independent placing moved out of
  `editor/home3d/placement.ts` (which keeps only the three.js transforms): `defaultSpot`,
  `clampToArea`, `freeSpotNear` (now with an `accept` filter), new `addItemNear` and
  `towardRooms`, `modelItem` / `primitiveItem` / `newLight`.
- `pages/home/useAddFurniture.ts` (+ test): shared by both views: catalog size (the model is
  measured only without one, loaded on demand so three.js stays out of the 2D chunk), one
  `addItems`, select the new piece; `assetFromDrag` (checked drag payload), `catalogSize`.
  `pages/editor3d/usePlacement.ts` now uses it.
- `AssetList` `onPick`: a row is also a button ("Add <name>") that adds with a click; still draggable.
- 2D: `components/Editor2D/FurniturePanel.tsx` (search + list) under the tools (`ToolPalette`
  takes children; the toolbar role moved to the tool buttons' own box; left sidebar scrolls);
  `Editor2D` adds at the middle of the view on click and at the drop point on a drag
  (`planView.ts` `stageToBoard` + test).
- e2e `editor2d-furniture.spec.ts`: two beds by click (sizes 1.65 × 2.1 and 1.0 × 2.05 m stored,
  0 conflicts), a bunk bed dragged from the library onto the living room (lands there), the bunk
  bed dragged onto the nearest bed (moves closer, stops at its boundary, 0 overlaps), the three
  beds in 3D, still there after a reload.

Checks: client `npm run check` 278 tests / 42 files (P2.5: 259), coverage 99.24 / 93.89 / 99.18 /
99.8 (P2.5: 99.23 / 93.82 / 99.18 / 99.8); `npm run build` OK, probe absent from `dist/`, no
three.js in the Editor2D chunk (the shared placing code is its own small chunk; Editor3D chunk
331 → 284 kB). `npm run e2e` 30/30 (P2.5: 29; 5.8 min), the look baselines matched unchanged. `@xplor/home` and the server are unchanged (not re-run).

## P3.1 results (2026-11-30)

Built (no UI change):
- `@xplor/home` `doors.ts` (+ test): the open door leaf's place, `doorLeafLocal` (wall frame) and
  `doorLeafSolid` (plan), with `DOOR_FRAME_WIDTH` / `DOOR_LEAF_THICKNESS`. The 3D fixture
  (`client/src/editor/scene/fixtures.ts`) now builds its leaf and handles from it (same geometry:
  the look baselines matched unchanged; a test checks the 3D leaf box equals the rule).
- `@xplor/home` `walk.ts` (+ test): constants from the answers (`EYE_HEIGHT` 1.6, `WALK_SPEED`
  1.4, `RUN_SPEED` 2.8, `BODY_RADIUS` 0.25, `BODY_HEIGHT` 1.8 = things wholly above don't block);
  `walkObstacles(level)` (wall pieces in the body's height range, door leaves, non-flat items, as
  convex footprints); `moveWalker(obstacles, from, delta, radius)` collide-and-slide (circle pushed
  out of each convex footprint, 4 passes; sub-steps ≤ radius / 2 so a slow frame can't tunnel);
  `isFreeSpot`; `walkStart(level)` (inside the first door in an exterior wall, facing in; else a
  free spot near the largest room's centroid, looking along its longer side; else near the area
  centre); `roomAt(rooms, p)` (smallest room containing the point).
- Tests (24 new): wall stops at its face, slide at an angle, 40 m step through a 2 cm wall stopped,
  curved wall blocks, window blocks, both realism-scene doors there and back (room names checked),
  0.7 m door passes / 0.45 m doesn't, the leaf blocks, the door head doesn't, sofa blocks and slides,
  rug and a shelf above the head don't, start inside a piece pushed out; walkStart at a front door
  (both wall directions), realism scene (living room centre), piece on the centre, no rooms, empty
  level, full room, nowhere free; roomAt nested / outside.
- Perf: `probe.ts` `routeView` / `routeSeconds` (+ test), test hook `walk(route)`,
  `e2e/realismScene.ts` `walkRoutes.livingToBedroom` (living room → door d1 → bedroom; a client
  test walks it with `moveWalker` and checks it is never blocked), `perf/fps.spec.ts` measures it at
  `WALK_SPEED` and eye height.

Baseline (P6000, 1920×1080, vsync off, median of 3; stats at the route's end):

| path | High 1× | Low 1× | High 1.5× | Low 1.5× | draw calls High / Low | triangles High / Low |
|---|---|---|---|---|---|---|
| walk (new) | 591 fps (p95 1.9 ms) | 918 (1.4) | 251 (2.3) | 925 (1.4) | 60 / 39 | 2,097 / 1,950 |
| overview | 498 (P2.5: 474) | 762 (785) | 378 (377) | 771 (781) | 96 / 67 | 4,061 / 3,794 |
| inside | 574 (576) | 943 (991) | 242 (239) | 959 (975) | 39 / 20 | 1,093 / 1,010 |

Checks: `@xplor/home` `npm run check` 110 tests (86 → 110), coverage 98.8 / 93.21 / 100 / 99.75;
client `npm run check` 283 tests / 43 files (P3.0: 278 / 42), coverage 99.24 / 93.89 / 99.18 /
99.8 (unchanged); `npm run build` OK; `npm run e2e` 30/30 (6.1 min), look baselines matched, idle
frames 0, budget unchanged (96 / 67 draw calls); server `npm run check` 253 passed + 5 skipped;
`perf:3d` 2/2. Not run: `perf:stability` (the picture didn't change).

## P3.2 results (2026-11-30)

Built:
- `client/src/editor/walk/walkSession.ts` (+ 13 tests): walk mode's state, no three.js / DOM.
  Held keys by `KeyboardEvent.code` (WASD + arrows, Shift runs; any keyboard layout), mouse look
  (right turns right, up looks up, pitch ±80°), `step(seconds)` moves with `moveWalker` (frame
  capped at 0.1 s, diagonals not faster), `camera()` at `EYE_HEIGHT`, `onChange` / `version`.
- `components/Editor/WalkControls.tsx` (in the Canvas): keys on `window` (ignored in inputs and
  with Ctrl / Cmd / Alt), click → pointer lock (Esc releases), drag to look where it is refused;
  frames only while a move key is held or the view turns; restores the orbit camera on leave.
  Written by hand rather than drei `PointerLockControls`: the session owns heading / pitch, so
  the pose, the collision and the test hook share one state.
- `components/Editor/SceneModeToggle.tsx` (+ test): Edit / Walk, top centre over the canvas.
  Dollhouse joins it in P3.4.
- `EditorCanvas` `walk` prop: no orbiting, picking, handles or grid in walk mode.
  `pages/Editor3D.tsx`: mode state (not stored), walk starts at `walkStart` each time, selection
  cleared, toolbar and side panels hidden (view-only), drops off, room label top left
  (`roomAt`, a room's name or its kind via `services/suggestions` `roomTypeName`), a hint at the
  bottom. `useSceneShortcuts` `walking`: only undo / redo answer.
- Test hook: `setMode`, `walkKeys(codes, ms)` (fixed 1/60 s steps), `walker`, `placeWalker`,
  `cameraPosition`; the hook's `setCamera` no longer drives the orbit controls while they're off.
- e2e `walk3d.spec.ts`: switch to Walk (panels gone, "Living room", eye at 1.6 m), baselines
  `walk-living` / `walk-doorway` (new), budget 34 draw calls / 795 triangles, 0 frames standing
  still for 1 s, through d1 to the bedroom (x 4.2 → 5.6, label "Bedroom") and back, Shift +
  ArrowUp into the north wall stops at y 0.375 (face 0.125 + radius), real keyboard W for 0.4 s
  moves forward and frames stop after, a mouse drag turns right, Ctrl+Z while walking undoes a
  delete (stored items 12 → 13), back to Edit: panels back, camera exactly where it was.
- `perf/fps.spec.ts`: the same walk route in walk mode (`walk-mode`).

Perf (P6000, 1920×1080, median of 3):

| path | High 1× | Low 1× | High 1.5× | Low 1.5× | draw calls High / Low |
|---|---|---|---|---|---|
| walk, Edit layout (P3.1) | 550 fps (591) | 953 (918) | 250 (251) | 934 (925) | 60 / 39 |
| walk-mode (new) | 386 (p95 1.8 ms) | 1,055 (1.3) | 166 (1.8) | 1,081 (1.2) | 58 / 39 |
| overview | 492 (498) | 763 (762) | 373 (378) | 754 (771) | 96 / 67 |

Walk mode at High is slower per frame because its canvas is ~1.46× wider (side panels hidden:
1,920 vs ~1,312 px) and AO costs per pixel (550 / 1.46 ≈ 376); at Low it is faster (no grid).
All far above 60 fps; p95 ≤ 1.8 ms.

Checks: client `npm run check` 297 tests / 45 files (P3.1: 283 / 43), coverage 99.28 / 94.15 /
99.24 / 99.81 (P3.1: 99.24 / 93.89 / 99.18 / 99.8; branch floor raised 93 → 94); `npm run build`
OK, probe absent from `dist/`; `npm run e2e` 31/31 (6.4 min), look baselines matched unchanged,
idle frames 0, budget unchanged (96 / 67); `perf:3d` 2/2. Not run: `@xplor/home` and server
checks (unchanged), `perf:stability` (the edit-mode picture didn't change; the two new walk
baselines matched on a second run).

## P3.3 results (2026-11-30)

Built:
- `HomeScene.setCeilingShadows(on)` (+ test): the merged ceiling mesh casts the sun's shadow only
  while walking (answer 4), kept across a walls rebuild (undo while walking), bumps `version()` so
  the shadow map is redrawn once. `Editor3D` switches it with the mode. Edit keeps today's light.
- Walk mode's lens `WALK_LENS` (`editor/walk/walkSession.ts`): fov 60° (Edit 50°; ≈ 90° across a
  16:9 view) and near plane 0.05 m (Edit 0.1). `WalkControls` sets it on entering and puts Edit's
  back on leaving. Test hook `lens()`; the walk e2e checks 60 / 0.05 in Walk and 50 / 0.1 back in
  Edit.
- Measuring: `perf/walkLook.spec.ts` (project `walk-look` in `playwright.perf.config.ts`): walk
  shots from 5 standing spots + 2 views aimed at the sun patches, mean brightness (luma 0..255) and
  share of dark pixels (< 40), High and Low.
- Ceiling glow NOT raised: walk mode didn't get too dark (numbers below).

Brightness, mean luma (dark-pixel share), 1280×720 headless GPU; "shadows" = ceiling shadows with
Edit's lens, "both" = what ships:

| spot | High before | High shadows | High both | Low before | Low shadows | Low both |
|---|---|---|---|---|---|---|
| walk start (living) | 150.1 (0.4%) | 149.9 (0.4%) | 150.9 (1.6%) | 179.9 | 179.8 | 182.6 |
| doorway d1 | 174.7 (0%) | 172.8 | 171.6 | 184.9 | 183.1 | 180.5 |
| bedroom → east window | 170.1 (0.2%) | 167.3 | 162.3 (1.0%) | 186.9 | 184.4 | 184.5 |
| kitchen → south window | 133.2 (3.4%) | 131.3 (3.4%) | 130.9 (2.8%) | 166.9 | 165.2 | 167.5 |
| living → north window | 177.4 (0.7%) | 169.0 (1.0%) | 166.0 (0.9%) | 204.3 | 197.2 | 191.4 |
| bedroom sun patch view | 156.8 (1.6%) | 147.8 (1.7%) | 150.5 | 185.7 | 177.6 | 177.5 |
| kitchen sun patch view | 146.5 (2.1%) | 137.6 (2.1%) | 136.9 | 179.3 | 171.4 | 171.4 |

(Low: 0% dark everywhere.) The ceiling shadows take 0–9 levels off; no view goes dark.
Before / after shots: `client/perf/results/walk-look/{before,shadows,after}-{high,low}-*.png`
(not committed).

Look: before, the sun lit every room through the missing roof (a bright streak on the bedroom's
north wall, sunlit bed and kitchen table). Now those are in shade and the sun lands only where it
comes through a window (visible on the kitchen floor by the stove). At fov 60 the walk start shows
the whole sofa wall with the corners, the doorway view shows more of the bedroom.

Budget in walk mode (e2e, High): 34 → 35 draw calls, 795 → 819 triangles (the ceiling in the
shadow pass); idle frames 0. Baselines `walk-living` / `walk-doorway` re-made on purpose;
the Edit baselines (`look3d`) are untouched.

Checks: client `npm run check` 298 tests / 45 files (P3.2: 297), coverage 99.29 / 94.18 / 99.24 /
99.82 (P3.2: 99.28 / 94.15 / 99.24 / 99.81); `npm run build` OK, probe absent from `dist/`.
`npm run e2e` 31/31 (6.4 min): Edit look baselines matched unchanged, walk baselines re-made
on purpose (a separate `walk3d --update-snapshots` run before). `perf:3d` 2/2 (P6000, 1920×1080,
median of 3; P3.2 in brackets): walk-mode High 1× 384 fps (386), Low 1× 1,010 (1,055), High 1.5×
167 (166), Low 1.5× 1,014 (1,081); p95 ≤ 2.1 ms; overview High 1× 490 (492). Shadow maps are drawn
only when the scene changes, so the ceiling's extra shadow draw costs nothing per walking frame.
Not run: `@xplor/home` and server checks (unchanged), `perf:stability` (no new noise source: the
walk baselines matched in the full e2e run after being made).

## P3.4 results (2026-11-30)

Built:
- `client/src/editor/scene/cutaway.ts` (+ 10 tests): the rule. Each wall's outward direction
  from its outside face (`exteriorSide` in scene-v1; walls inside the home never hide; a plan
  with no outside faces at all uses "away from the middle of the walls"); `viewSector` = the
  camera's viewing direction in 8 sectors of 45°; `hiddenWallIds` = walls whose outside turns
  toward the sector by more than `FACING_MIN` 0.3. Straight in front of a side hides that side;
  over a corner, both sides.
- Doors and windows grouped by wall (`buildFromSceneV1`, `fixturesId(wallId)`): one decor object
  per wall with openings (each still merged by part), so a hidden wall takes its doors and windows
  with it.
- `HomeScene.setDollhouse(on, sector)` / `hiddenWalls()` (+ test): ceilings hidden, cut walls and
  their fixtures hidden; `version()` moves (shadow maps redrawn) only when the hidden set
  changes; kept across a rebuild (undo); everything back on leaving.
- `SceneModeToggle`: Edit / Walk / **Dollhouse**. `EditorCanvas` `dollhouse` prop: the sector is
  computed each drawn frame (before the shadow check); the orbit stays at least 25° over the
  horizon (`maxPolarAngle` 65°); editing as in Edit (panels, handles, keys); picking skips hidden
  objects, so a click goes through a cut wall to the room.
- Exports: each exported object is made visible (three's exporter skips hidden objects), so a GLB
  saved while in the dollhouse still holds the cut walls (`exportGLB.test.ts`).
- Test hook: `hiddenWalls()`, `screenPoint(p)`. e2e `dollhouse3d.spec.ts`: in Edit, a click on the
  sofa hits wall s1; in Dollhouse from overview's corner e1 / e2 / s1 / s2 are cut, from the
  north-west n1 / n2 / w (baselines `dollhouse-south-east`, `dollhouse-north-west`), budget, 0
  idle frames, the same click selects the sofa and two ArrowLeft move it 0.1 m (stored), a camera
  1 m high is lifted to ≥ 25°, back in Edit nothing is cut.

GPU (e2e, High unless noted; P3.3 in brackets): dollhouse 83 draw calls / 3,694 triangles;
overview 104 (96) / 4,061 (4,061), Low 75 (67); walk 36 (35) / 639 (819). The +8 in Edit is the
fixtures per wall (12 meshes instead of 4, with their shadow passes); walk has fewer triangles
because a wall's fixtures behind the walker are now culled. All far under the 300 ceiling.

Checks: client `npm run check` 310 tests / 47 files (P3.3: 298 / 45), coverage 99.3 / 94.28 /
99.25 / 99.82 (P3.3: 99.29 / 94.18 / 99.24 / 99.82); `npm run build` OK, probe absent from
`dist/`; `npm run e2e` 32/32 (6.8 min): Edit and Walk baselines matched unchanged, the two
dollhouse baselines are new. Not run: `@xplor/home` and server checks (unchanged), `perf:3d`
(left for P3.5's budget table per mode), `perf:stability` (the dollhouse baselines matched in
the full run after being made in a separate run).

## P3.5 results (2026-11-30)

Built:
- `components/Editor/Navbar.tsx`: "VR Preview" (a "coming later" toast) is now **"Walk
  through"** (footprints icon, prop `onWalkThrough`); `Editor3D` wires it to `setMode('walk')`,
  which starts at `walkStart` each time, from Edit or Dollhouse. Navbar test updated.
- e2e `walk3d.spec.ts`: back in Edit, "Walk through" enters Walk (toggle pressed, panels gone,
  "Living room", walker exactly at the walk start), then Edit again.
- `perf/fps.spec.ts`: the overview orbit also in the dollhouse (`dollhouse`), so `perf:3d`
  covers every mode.

Budget per mode (`perf:3d`, P6000, 1920×1080, median of 3; draw calls / triangles at the path's
end; p95 = worst run's 95th-percentile frame time):

| mode (path) | High 1× | Low 1× | High 1.5× | Low 1.5× | draw calls High / Low | triangles High / Low |
|---|---|---|---|---|---|---|
| Edit (overview orbit) | 475 fps (p95 2.6 ms) | 733 (1.7) | 376 (2.9) | 750 (1.7) | 104 / 75 | 4,061 / 3,794 |
| Edit (inside orbit) | 576 (2.0) | 968 (1.4) | 241 (4.2) | 967 (1.4) | 35 / 16 | 757 / 674 |
| Walk (walk mode, d1 route) | 397 (2.1) | 1,008 (1.3) | 169 (1.9) | 1,032 (1.2) | 59 / 40 | 2,021 / 1,874 |
| Dollhouse (overview orbit) | 492 (2.4) | 755 (1.8) | 372 (2.8) | 759 (1.6) | 93 / 68 | 3,874 / 3,667 |

(The same route walked in Edit's layout: High 1× 591, Low 1× 930, 61 / 40 draw calls.) Every
mode is far above 60 fps with p95 ≤ 4.2 ms, and far under the e2e ceiling of 300 draw calls /
500k triangles. The dollhouse orbit is as fast as Edit's although the cut walls change (and the
shadow maps are redrawn) at each 45° sector. e2e budget (High, end of each spec): Edit overview
104 / 4,061 (Low 75), Walk 36 / 639, Dollhouse 83 / 3,694; unchanged from P3.4.

Checks: client `npm run check` 310 tests / 47 files, coverage 99.3 / 94.28 / 99.25 / 99.82
(unchanged from P3.4: a renamed prop only); `npm run build` OK, probe absent from `dist/`;
`npm run e2e` 32/32 (8.0 min), all look, walk and dollhouse baselines matched unchanged;
`@xplor/home` `npm run check` 110 tests, coverage 98.8 / 93.21 / 100 / 99.75; server `npm run
check` 253 passed + 5 skipped (39 files); `perf:3d` 2/2; `perf:stability` twice, 2/2 each (GPU
and SwiftShader, 15.2 min each).
Not checked by hand: Esc releasing pointer lock in a real browser (headless can't).

## Findings

- **Cut walls cast no shadow (P3.4).** A hidden wall is not drawn in the shadow pass either, so
  from the north-west the sun floods the living room floor where the north and west walls would
  shade it (see `dollhouse-north-west`). **Decided by the user (2026-11-30): hidden walls cast
  no shadow** (as built; no shadow-only copy).
- Interior walls never hide in the dollhouse (they divide the rooms; from ≥ 25° above they hide
  little). A camera low over a long interior wall still sees it in the way.

- **Walk-mode canvas didn't shrink back.** Returning to Edit, the canvas kept its walk-mode
  width (a flex child's min-width is its content) and pushed the right panel off screen. Fixed with
  `min-w-0` on the canvas box; the e2e checks the panels and the camera after leaving.
- **Walk mode at eye height looks flat** (walk-living baseline: the room's far wall fills the view
  at fov 50, no sun through the windows yet): P3.3's job (ceiling shadows, fov / near plane).
- Pointer lock in headless Chrome: the e2e drags to look and frees the mouse from the page
  (`document.exitPointerLock`); Esc releasing it is browser behaviour, not checked (try it by hand).
- **Curved walls block whole when walking.** The 3D view doesn't cut openings into curved walls
  (known F9 limit) and draws no door there, so `walkObstacles` ignores openings on curved walls:
  walking matches what is seen. If curved-wall openings are ever cut in 3D, drop that rule.
- Door casings don't block (the gap is the full opening width); with a 0.25 m body a 0.7 m door
  still has 0.1 m to spare at the leaf. Boundaries are still boxes (an L-sofa blocks its whole box).
- The realism scene has no door to the outside, so its walk starts at the living room's centre
  (2.5, 3.25) looking +y.

- **New furniture could land outside the house.** A 2D project's board is often much larger than
  the plan, so "the middle of the view" was empty board: the first e2e run put the single bed at
  (9.3, 3.97) m, outside both rooms, drawn red. The rules flag a piece outside every room but
  don't refuse it. Fixed in `addItemNear` (both views): start in the nearest room, accept only
  spots in a room when the plan has rooms. The 3D drops get the same rule.
- A room label's hit box (≥ 200 board px wide) lies over furniture in 2D: pressing a piece under a
  room name selects / moves the label. The e2e presses a piece near its top edge. Worth a look
  later (labels' hit box sized to their text), not changed here.
- `waitForSave` returns at once when the status still reads "Saved" before the 1.5 s autosave
  starts: assertions on the stored document after an edit must poll (`expect.poll`).

- **Sun patches are faint (P3.3).** The sun (intensity 1.6) is weak next to the environment light
  and AO, so a window's patch on the floor is a soft lift, not a bright pool; on the bedroom bed it
  is a 0.2 m strip by the wall and hard to see. Making it stronger means a brighter sun in walk mode
  (and darker shade) or lower ambient there: a look decision, not taken here.
