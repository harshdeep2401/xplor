# Continue P2: realism, real-time 3D look (live handoff)

If a chat runs out of context, the next one starts here. Read `CLAUDE.md`, then
`docs/plans/product-plan.md` §2 and §P2 (and its "Start here" note), then this file.

**State: P2 MINIMUM DONE 2026-11-30 (P2.1–P2.5; waiting for review and commit). Stretch (P2.6 time-of-day, P2.7 style material sets) not started. Next workstream: P3 walkthrough (`product-plan.md` §P3).**

## Answers (user, 2026-11-29)

1–4, 6, 7, 9: as recommended (repo `client/public/textures/`; `RoomEnvironment`, HDRI only if
needed; `@react-three/postprocessing` + `postprocessing` + `n8ao`; KTX-Software `ktx` CLI, encoded
files committed; ACES with a Neutral comparison, oak / tile / warm white / white doors open 90° /
white frames; quality toggle High default, per browser; baselines Windows-only until F10).
5: **all measuring on this PC only** (user, 2026-11-30: the MacBook won't be used). So the budget is
machine-independent ceilings (draw calls, triangles, texture memory) checked in e2e, plus P6000 fps
uncapped as a RELATIVE number (before / after each step), plus the Low quality preset as the
fallback for weak machines. No absolute laptop fps claim can be made; reports say so.
8: **the outer face of exterior walls gets its own material** (in the minimum, P2.3). "Exterior" is
derived in `@xplor/home` from the plan's outer boundary, not stored.

Method (as in P1): measure first, change one thing, measure again, report with numbers and
before/after screenshots, stop for review and commit after each step.

## What the 3D view is today (read from the code, 2026-11-29)

- **Renderer** (`client/src/pages/Editor3D.tsx`): `<Canvas shadows camera={{ position: [10, 10, 10],
  fov: 50 }}>`. R3F 9 defaults are in force, so tone mapping is ALREADY ACES filmic and output is
  sRGB. Shadow type is R3F's default (PCF soft). No environment map, no exposure setting, no DPR cap,
  `frameloop` is `always` (renders every frame even when nothing moves).
- **Lights:** two ambient lights (a fixed fill 0.7 + the document's `environment.ambient`, default
  0.6) and one directional sun at `homeToSceneV1`'s `SUN` position, intensity 1.5, **casting no
  shadow**. Placed lights (`homeScene.ts` `makeLight`) are point / spot lights that DO cast shadows
  (each one a shadow map, 6 for a point light); catalog lamps get an extra non-shadow point light.
- **Walls** (`editor/scene/buildFromSceneV1.ts` + `wallPieces.ts`): one `Group` per wall of
  `BoxGeometry` pieces around door / window HOLES; curved walls are 32 boxes. **A new
  `MeshStandardMaterial` per wall** (colour `#e8e8e8` from scene-v1's single wall material), no UVs
  scaled to size, walls don't cast or receive shadows.
- **Floors:** one `ShapeGeometry` per derived room, grey `#cfcfcf`, double sided, a new material
  per room. Room types come from `describeHome` (scene-v1 rooms carry `type`), unused for looks.
- **No ceilings, no glass, no door or window models.** Openings are holes only. The 2D view draws a
  door open at 90°, hinged at its left edge (`Openings.tsx`); home-v1 openings have no hinge / swing
  field.
- **Items** (`editor/home3d/homeScene.ts`): Kenney GLBs from `server/public/furniture` (120 models,
  2.6 MB) loaded by three-stdlib's `GLTFLoader`, fitted to `baseSize`, cast + receive shadows;
  colour / texture overrides in `editor/scene/appearance.ts` (materials cloned before editing).
- **Exterior / interior** walls are not known in home-v1 (detection-v1 only).
- **What e2e can check in WebGL today:** the canvas exists, no console errors, and outcomes through
  the panels and the API (`e2e/scene3d.ts`). It cannot check pixels, what the camera sees, frame
  rate or GPU cost: there is no camera control or render statistics a test can reach, and nothing
  says "everything has loaded". The handles' mouse drag on the canvas is not covered.

## Proposed steps (each ends in a stop for review and commit)

| Step | Status | What |
|---|---|---|
| P2.1 Measure: fixed scene, test hook, fps script, screenshot baseline | ✅ done 2026-11-30 (client check 229 tests, coverage 99.13 / 93.45 / 99.16 / 99.8; build, probe absent from `dist/`; e2e 29/29; server and `@xplor/home` untouched) | no visual change; baseline below. Built: `e2e/realismScene.ts` (3 rooms, 0 conflicts, types living / bedroom / kitchen), `HomeScene.loading()` (+ test), `editor/scene/probe.ts` (+ test), `components/Editor/SceneProbe.tsx` (VITE_E2E only; checked absent from `dist/`), `playwright.perf.config.ts` + `perf/{measure,fps.spec,stability.spec}.ts`, `npm run perf:3d` / `perf:stability`, `e2e/look3d.spec.ts` (draft) |
| P2.2 Renderer and light: environment, exposure, sun shadows, AO + quality toggle | ✅ done 2026-11-30 (client check 238 tests, coverage 99.14 / 93.35 / 99.17 / 99.8; build: new lazy chunk `SceneLighting` 277 kB / 123 kB gzip, 3D only; probe absent from `dist/`; e2e 29/29) | `frameloop="demand"` moved to P2.5 (measure there) |
| P2.3 PBR materials: floors by room type, painted walls, exterior faces, shared materials, KTX2 | ✅ done 2026-11-30 (client check 252 tests, coverage 99.23 / 93.69 / 99.17 / 99.8; `@xplor/home` check 86 tests; server check 253 + 5 skipped; build (Editor3D chunk 267 → 331 kB, KTX2 loader + merge utils); e2e 29/29; stability 0 px) | see "P2.3 results"; wall merge and on-demand shadows pulled forward from P2.5 |
| P2.4 Ceilings, window glass, door and window models | ✅ done 2026-11-30 (client check 259 tests, coverage 99.23 / 93.69 / 99.17 / 99.8; server check 253 + 5 skipped; build; e2e 29/29; stability 0 px twice) | see "P2.4 results" |
| P2.5 Performance pass against the budget; full DoD; docs | ✅ done 2026-11-30 (client check 259 tests, coverage 99.23 / 93.82 / 99.18 / 99.8; build; e2e 29/29; stability 0 px twice; server and `@xplor/home` unchanged since their P2.4 runs) | see "P2.5 results" |
| P2.6 (stretch) time-of-day slider | not planned yet | |
| P2.7 (stretch) per-style material sets (feeds P5) | not planned yet | |

### P2.1 Measure (baseline, no look change)

1. **Fixed scene** `realismScene` (in `client/e2e/`, plain home-v1): three rooms (living room,
   bedroom, kitchen or bathroom, named by labels so types are right), 2 doors, 3 windows, ~10 catalog
   items, 1 placed light. Same document for the fps script and the screenshots.
2. **Test hook**, only when `VITE_E2E=1` (dead code in the production build, checked by grepping
   `dist/`): `window.__xplor3d = { setCamera(preset), whenReady(), stats() }`. `whenReady` resolves
   once every model and texture has loaded and N frames have rendered; `stats` returns
   `renderer.info` (draw calls, triangles, geometries, textures) and the scene's object counts.
   Camera presets: `overview` (today's framing), `living` (eye height inside the living room),
   `window` (looking at a window and door).
3. **fps script** `npm run perf:3d` (Playwright, HEADED on the real GPU, not part of `npm run e2e`):
   Chrome with `--disable-gpu-vsync --disable-frame-rate-limit` (otherwise the P6000 just reports the
   60 Hz cap), 1920×1080, DPR 1 and 1.5, a fixed 10 s camera orbit, 3 runs: median fps, p95 frame
   time, draw calls, triangles, texture count, JS heap. Results to `client/perf/results/`
   (gitignored); the baseline is copied into this file.
4. **Machine-independent budget check** in e2e: draw calls and triangles of the fixed scene under a
   ceiling (set from the baseline + margin). Catches "a change tripled the draw calls" on any
   machine.
5. **Screenshot stability spike** before any baseline: render each preset 20× across 2 fresh browser
   launches in headless Chrome, (a) on the default GPU path, (b) with `--use-angle=swiftshader`
   (software, expected to be deterministic). Measure the pixel diff; pick the configuration with
   ~0 diff and set `maxDiffPixelRatio` from the measured noise (with margin). If neither is stable,
   AO / shadow noise is the likely cause: fixed AO seed or a lower-noise setting for the test.
6. **Baseline spec** `e2e/look3d.spec.ts`: `expect(canvas).toHaveScreenshot()` per preset, fixed
   viewport 1280×720, DPR 1. Baselines committed (Playwright adds `-chrome-win32`; CI's Linux
   baselines come with F10). Every later step updates them on purpose (`--update-snapshots`) and
   shows the before / after PNGs in its report.

### P2.2 Renderer and light

- Environment light for reflections and ambient (see decision 2), document ambient kept as its
  strength; drop the fixed 0.7 fill light.
- Exposure set explicitly; tone mapping ACES (already on) unless decision 6 picks another.
- Sun casts soft shadows; its shadow camera fitted to the home's bounds (from `describeHome`'s
  area), shadow map size by quality. Walls and floors cast / receive.
- AO as post-processing (decision 3) with a **quality toggle** Low / High (Low = no AO, smaller
  shadow maps, DPR ≤ 1). Where the toggle lives: decision 7.
- `frameloop="demand"` if the handles and model loading can invalidate correctly (less heat on
  laptops); measured, not assumed.
- Tests: pure modules for the shadow-camera fit and quality presets (`editor/scene/`), component
  test for the toggle, re-baselined screenshots, fps vs P2.1.

### P2.3 PBR materials

- Textures from ambientCG / Poly Haven (CC0): light oak floor, light tile, painted plaster wall,
  white ceiling (colour, normal, roughness; 1K). Encoded to KTX2 (decision 4), stored per decision 1,
  with a `LICENSES` file listing source URLs.
- Floor material by derived room type: wood for living / bed / hall / unknown, tile for kitchen /
  bath (decision 6). The mapping lives in `@xplor/home` next to `homeToSceneV1` (likely an optional
  `materialId` on scene-v1 rooms: derived, not stored), so GLB export and P4's Blender get the same
  look.
- **Shared materials:** one per kind instead of one per wall / room. UVs in metres (planks keep their
  size whatever the room), walls with box UVs scaled to their length / height.
- The existing item colour / texture editing keeps working (its tests stay green).
- **Exterior walls** (answer 8): `@xplor/home` derives which walls lie on the plan's outer boundary
  and which of their two faces looks out; the 3D view gives that face the exterior material (wall
  boxes get a per-face material group). Pure function + tests in `@xplor/home`.

### P2.4 Ceilings, glass, doors and windows

- **Ceilings** from room polygons at wall height, rendered so they are seen from below only
  (backface culled from above), so today's orbit view still looks in. P3's dollhouse hides them.
- **Windows:** procedural frame + glass pane (parametric boxes sized to the opening and wall
  thickness, so they fit every opening exactly with no model files). Glass: transparent physical
  material reflecting the environment; real transmission only at High quality if it is affordable.
- **Doors:** procedural frame + leaf + handle, open at 90° and hinged where the 2D view draws it
  (decision 6). No schema change.
- Shared geometry / materials across openings; still one selectable wall per wall.
- Known limit kept: windows on curved walls stay uncut (existing F9 limit).

### P2.5 Performance and done

- Measure the fixed scene against the budget (decision 5); fix where it matters (merge wall pieces
  per material, instancing for repeated frames, shadow map sizes, DPR cap).
- Full definition of done: client `check`, `build`, `e2e`; server `check` (contracts if scene-v1
  changed); `@xplor/home` `check`; docs/05 (3D look, quality toggle, asset pipeline, screenshot
  baselines), `contracts/README.md`, `.env.example` if anything new; this file and the product plan.

## Decisions (the user's, with recommendations; none taken yet)

1. **Where HDRI / texture files live.** Recommend `client/public/textures/` in the repo (served by
   the static host, cached, works offline in dev): ~5 texture sets at 1K in KTX2 ≈ 5–10 MB, plus a
   size check in the client tests. Move to R2 / CDN with P5's catalog. Cost $0. Alternative: R2 now
   ($0 under the free tier, but CORS, config and a network dependency for dev and tests).
2. **Environment light.** Recommend three's built-in `RoomEnvironment` (procedural, 0 bytes, MIT,
   already installed): right for interiors. Add one 1K Poly Haven HDRI (CC0, ~1.5 MB) only if the
   screenshots need a sky through the windows, or with the time-of-day stretch.
3. **Post-processing / AO dependency.** Recommend `@react-three/postprocessing` 3.2.2 (MIT) +
   `postprocessing` 6.39.6 (Zlib) + `n8ao` 2.1.0 (ISC): fast AO with a half-resolution mode for
   weak laptops, effects merged into few passes; loaded only with the 3D chunk. Check peer ranges
   against three 0.184 / R3F 9 at install. Alternative: three's own `EffectComposer` + `GTAOPass`
   (MIT, no new dependency, slower and more code).
4. **KTX2 tooling.** Recommend KTX-Software's `ktx` CLI (Apache-2.0, free, Windows installer) as a
   dev-only tool run by a documented script; the encoded files are committed, so nobody else needs
   it. Loading uses three's `KTX2Loader` + basis transcoder (MIT, already in `three`). Same pipeline
   serves P5's models. Alternative: plain 1K WebP now and KTX2 in P5 (simpler; ~4× more GPU memory
   per texture, fine for 5 textures).
5. **"Typical laptop" for 30 fps.** Recommend: a ~2021 thin laptop, Intel Iris Xe, 1920×1080,
   Chrome, DPR 1.25, High quality ≥ 30 fps on the fixed 3-room scene, Low ≥ 30 fps on weaker. Is
   there such a machine to measure on? Without one, the P6000 numbers are relative only; the budget
   then rests on draw calls / triangles / texture memory ceilings plus Low quality as the fallback.
6. **Default look.** Recommend: ACES (as planned; show a Neutral tone-mapping screenshot for
   comparison, since ACES shifts saturated furniture colours); light oak floors, light grey tile in
   kitchen / bath, warm white matt walls, white ceilings, white painted doors open at 90° as in 2D,
   white window frames.
7. **Quality toggle:** default High, a Low / High switch in the 3D top bar, remembered per browser
   (localStorage), not in the document. Automatic downgrade on low fps: later.
8. **Exterior wall outer face material** (render / plaster): recommend not in the minimum.
9. **Screenshot baselines are Windows-only** until F10 (e2e in CI) is picked up. Recommend accepting
   that.

## P2.1 baseline (2026-11-30, this PC: Quadro P6000, Chrome, `realismScene`)

Screenshot stability (`npm run perf:stability`, run twice, canvas 672×669, 3 presets): **0 pixels
different** in every comparison (10 shots in one page, after a reload, across two browser launches)
on both paths: headless GPU (ANGLE D3D11, P6000) and SwiftShader. Baselines therefore use plain
headless Chrome on the GPU (what users see, no flags), tolerance `maxDiffPixelRatio` 0.002.

GPU counters (overview preset): 68 draw calls, 3,451 triangles, 67 geometries, 2 textures,
7 programs. Inside the living room: 12 draw calls, 583 triangles. Budget set in
`e2e/look3d.spec.ts`: ≤ 300 draw calls, ≤ 500k triangles (fixed envelope, not baseline + margin).

Frame rate (`npm run perf:3d`, 1920×1080, vsync off, median of 3 × 10 s orbits):

| path | 1× | 1.5× |
|---|---|---|
| overview | 779 fps (p95 1.6 ms) | 764 fps (p95 1.6 ms) |
| inside the living room | 1019 fps (p95 1.3 ms) | 1005 fps (p95 1.4 ms) |

Runs agree within ~3%. Pixel ratio barely changes it: today's scene is CPU / per-frame-overhead
bound, not fill bound. Relative numbers only (no laptop, answer 5).

## P2.2 results (2026-11-30)

Built: `editor/scene/lighting.ts` (+ test: quality presets, `sunRig`, environment strength),
`components/Editor/SceneLighting.tsx` (RoomEnvironment, fitted soft sun, N8AO + ACES at High),
`QualityToggle` + `pages/editor3d/useRenderQuality` (+ test), `HomeScene.setLightShadows` (+ test),
walls / floors cast and receive shadows, `Editor3D` (fill + ambient lights removed, `shadows=
"percentage"`, dpr from quality). Dependencies: `@react-three/postprocessing` 3.2.2 (MIT),
`postprocessing` 6.39.6 (Zlib), `n8ao` 2.1.0 (ISC, comes with the first), and `@react-three/fiber`
9.6.0 → 9.8.2 (required by the first). Production audit: 0 vulnerabilities.

Tuning (by the screenshots): environment 1.0 + sun 2.2 clipped whites and hid AO and shadows →
environment 0.4 (default ambient 0.6 × 0.4 / 0.6), sun 1.6; AO 2.5 / 0.6 m was barely visible
(checked with N8AO's AO-only view) → 5 / 0.9 m. Exposure stays 1 (same in High and Low).

The probe's `stats()` now counts a WHOLE frame (auto-reset off, reset once per frame): with the
composer a frame is several renders and three resets the counters per render, so it reported 1 draw
call. P2.1's 68 was already per frame (no composer then).

Stability with AO: `perf:stability` (GPU) twice → still **0 pixels different** everywhere.

| (overview preset) | draw calls | triangles |
|---|---|---|
| P2.1 | 68 | 3,451 |
| P2.2 High | 246 | 10,776 |
| P2.2 Low | 130 | 6,415 |

High: sun shadow pass + the placed light's 6-face shadow pass now include the walls, plus AO
passes. Under the 300 ceiling, but close: P2.5 should merge wall pieces (each piece is a draw call
in every pass).

Frame rate (median of 3, 1920×1080, vsync off):

| path | P2.1 1× | High 1× | Low 1× | P2.1 1.5× | High 1.5× | Low 1.5× |
|---|---|---|---|---|---|---|
| overview | 779 | 339 | 755 | 764 | 358 | 776 |
| inside | 1019 | 471 | 1062 | 1005 | 251 | 1071 |

High costs ~55% of the frame rate at 1× and ~75% inside at 1.5× (AO and shadows scale with
pixels); Low is back to P2.1. Relative numbers on a P6000 only.

## P2.3 results (2026-11-30)

Built: `@xplor/home` `surfaces.ts` (+ test: outside face per wall by probing both sides for rooms
along the chord; floor material by room type), scene-v1 `exteriorSide` / `exteriorMaterialId`
(contract + generated types + README), `homeToSceneV1` materials (paint `#f1ede6`, render
`#dcd8d0`, wood, tile); client `editor/scene/surfaces.ts` (specs, `metreUvs`, `outsideFaceParts`,
`mergeWallParts`), `surfaceLibrary.ts` (shared materials, KTX2 loading), `buildFromSceneV1`
(library materials, merged walls, floors now face up and single-sided), `HomeScene` (surfaces dep,
shared materials never disposed on rebuild, `loading()` counts textures, `attachRenderer`,
`version()`), shadow maps on demand (`EditorCanvas`), `scripts/encode-textures.mjs`,
`public/textures/` (4 sets, 11 KTX2 files, 3.8 MB, `LICENSES.md`), `public/basis/` (three's
transcoder, kept byte-equal by a test).

Textures (ambientCG, CC0, 1K): oak `WoodFloor051` (1.8 m tile), tile `Tiles105` tinted
`#e2e2de` (1 m), paint `Plaster002` normal + roughness only under `#f1ede6` (1.5 m, normal 0.35),
exterior render `Plaster003` tinted `#ece8e0` (2 m, normal 0.8).

KTX-Software is not on winget: the official v4.4.2 Windows installer was unpacked with 7-Zip into
the session scratchpad (not installed); the script documents the installer.

Found on the way:
- `ktx create --normal-mode` stores normals as two channels (X+Y) for the shader to rebuild Z;
  three's materials read RGB normals, so walls looked like speckled granite. Normals are plain RGB
  UASTC now. Roughness is RGB too (three reads it from green).
- Per-piece outside faces doubled draw calls (246 → 438 over the 300 ceiling): each wall's pieces
  are merged now (1 or 2 draw calls per wall, curved walls 1 instead of 32).
- Still 301 > 300: shadow maps (sun + the placed light's 6 faces) were redrawn every frame. Now
  only when the scene changes: a steady frame (orbiting) is **91 draw calls** at High, 62 at Low
  (P2.2: 246 / 130). A frame where something changed still redraws them all (e.g. while dragging
  furniture); the budget test measures the steady frame.
- First e2e run after adding the KTX2 loader timed out at "Loading…": Vite re-bundled
  dependencies on first load; a re-run passed. Not seen again.
- The server's golden converter test lists scene-v1 materials: updated to the four surfaces.

Frame rate (median of 3, 1920×1080, vsync off; steady frames, shadows not redrawn):

| path | P2.2 High 1× | P2.3 High 1× | P2.3 Low 1× | P2.2 High 1.5× | P2.3 High 1.5× | P2.3 Low 1.5× |
|---|---|---|---|---|---|---|
| overview | 339 | 561 | 1002 | 358 | 373 | 950 |
| inside | 471 | 575 | 1376 | 251 | 239 | 1354 |

Draw calls (steady frame): overview High 91, Low 62; inside High 34, Low 15. Textures cost little
at 1×; at 1.5× AO dominates (inside 251 → 239).

- `contracts/scene-v1.schema.json` was rewritten by a JSON tool (whole file re-indented by
  Prettier afterwards): to be restored from git by the user and the two fields re-added as a
  minimal edit.

## P2.4 results (2026-11-30)

Built: `editor/scene/fixtures.ts` (+ test), `FIXTURES` / `FIXTURE_MATERIALS` in `surfaces.ts`
(library supports emissive / metalness), `buildFromSceneV1` (merged door and window parts by
part, merged ceilings, `decor` objects), `SceneObject.decor` + pick filter in `EditorCanvas`.
`contracts/scene-v1.schema.json` restored to its original formatting (from the commit before P2.3,
checked identical apart from the two new fields) with the two fields added in its own style.

Look decisions taken (shown to the user in the report, easy to change):
- Glass = opaque pale-sky pane with a soft glow (`#dce9f5`, emissive 0.8), not transparent.
- Ceilings and white paint get a faint glow (0.25 / 0.12) for the missing bounced light: without
  it the ceiling corners rendered at RGB ~25–46 (near black).
- Ceilings cast no shadow: the sun still lands on floors "through the roof". Making them cast
  would light rooms only through windows (more real, much darker without bounced light).
  Revisit with P3's walk mode / the time-of-day stretch.

Draw calls (steady frame, overview): High 96, Low 67 (P2.3: 91 / 62): all openings add 4 meshes,
ceilings 1. Frame rate (median, 1920×1080): High overview 594 / inside 576 fps at 1×, 378 / 238
at 1.5×; Low 1025 / 1411 at 1×. Same as P2.3 within noise.

## P2.5 results (2026-11-30)

Done earlier, pulled forward when the budget test caught them: wall pieces merged (P2.3), shadow
maps redrawn only on change (P2.3), door / window parts and ceilings merged (P2.4).

This step: Canvas `frameloop="demand"`. `HomeScene.onChange` (listeners; every change and every
model / texture arrival, the surface library now calls back instead of being polled) →
`invalidate()` in `EditorCanvas`; the test hook asks for frames while it has work and counts
frames (`frames()`). Measured: an idle view drew **63 frames per second before, 0 after** (e2e
now asserts 0 in an idle second). The pictures did not change (baselines matched without
updating).

### Against the budget (minimum item 4, fixed 3-room scene, overview, steady frame)

| | ceiling | P2.1 (start) | P2 done, High | P2 done, Low |
|---|---|---|---|---|
| draw calls | 300 | 68 | 96 | 67 |
| triangles | 500,000 | 3,451 | 4,061 | 3,794 |
| idle frames / s | 0 (asserted) | 63 | 0 | 0 |

The "30 fps on a typical laptop" could not be measured: no laptop (user, answer 5). What stands in
for it: the scene sits far under the draw-call / triangle ceilings for integrated GPUs, a frame on
a P6000 takes ~1.7–4 ms at High, the costliest part (AO + shadows) scales with pixels and goes
away at Low, and nothing is drawn while idle. A real laptop measurement remains open.

Frame rate while moving (median, 1920×1080, vsync off), after `frameloop="demand"`:

| path | High 1× | Low 1× | High 1.5× | Low 1.5× |
|---|---|---|---|---|
| overview | 474 (P2.4: 594) | 785 (1025) | 377 (378) | 781 (992) |
| inside | 576 (576) | 991 (1411) | 239 (238) | 975 (1381) |

The uncapped maximum fell where frames are cheapest (Low, High overview at 1×) with identical
draw calls and triangles: at 1–2 ms per frame the on-demand scheduling (one `invalidate` per
frame from the orbit) shows; where rendering dominates (High at 1.5×, inside) nothing changed. A
screen caps at 60 Hz, so this costs nothing in use; idle drops from 63 frames/s to 0.

## Findings

- R3F's `shadows` asks for `PCFSoftShadowMap`, which three r184 deprecates and replaces with plain
  PCF (console warning `PCFSoftShadowMap has been deprecated. Using PCFShadowMap instead`): today's
  shadows are not soft. P2.2 picks a supported soft shadow (e.g. PCF with radius, or VSM).
- R3F 9 still uses the deprecated `THREE.Clock` (console warning only; R3F's to fix).
- A screenshot takes a few seconds in the stability script (~6 s per compare cycle, ~7 min per
  project); the e2e look spec takes ~14 s for its 3 shots, so it was not investigated further.
- Windows show the page's dark background (no sky / environment); floors and walls are the same
  grey; the sun casts no shadow (baseline pictures in `e2e/look3d.spec.ts-snapshots/`).

- Tone mapping is already ACES (R3F default), so the realism gap is light (no environment, sun
  without shadow, flat ambient), materials (flat colours, one material per wall / room) and
  missing parts (ceilings, glass, door / window models), not tone mapping itself.
- Fps on the user's P6000 is capped by vsync unless Chrome runs with `--disable-gpu-vsync
  --disable-frame-rate-limit`; uncapped P6000 numbers do not predict a laptop.
