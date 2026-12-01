# Continue P5: catalog and styles (live handoff)

If a chat runs out of context, the next one starts here. Read `CLAUDE.md`, then
`docs/plans/product-plan.md` §2 and §P5, `docs/plans/continue-p3.md` (method, budget per mode),
then this file.

**State (2026-12-01): questions answered (see "Answers"); P5.0, P5.1 and P5.2 done; next P5.3
(sourcing, role by role).**

Method (as in P1 to P3): measure first, change one thing, measure again, report with numbers and
before / after screenshots, stop for review and commit after each step.

## What P5 covers (product-plan §P5)

Minimum: ~60 to 100 **realistic** furniture items covering the recommender's roles, CC0 first
(Poly Haven), CC-BY where needed (author, licence and source URL per item, an attributions page);
a **repeatable asset pipeline** (metres, origin at the base centre, measured dimensions into the
catalog JSON, **Draco + KTX2**, one consistent thumbnail per item, seeded into `Asset`); **2
styles** (e.g. modern, Scandinavian) as catalog tags + material sets, the Kenney kit kept as the
"simple" style and fallback; catalog storage on R2 / CDN if the repo gets too heavy (**ASK USER**).
Stretch: 3+ styles, a materials library users can apply, "restyle room".

## What exists today (read from the code, 2026-11-30)

- **Catalog file:** `server/scripts/furniture-catalog.json`: ONE source (`kenney`) and ONE
  licence for the whole file (CC0, Kenney Furniture Kit 2.0), 120 items. Each item: `slug`,
  `name`, `category`, `model` / `preview` (files in `server/public/furniture/models` and
  `previews`, 2.6 MB in the repo, public), `dimensions` (metres, x width / y height / z depth, ≤ 6 m),
  `roomTypes`, `tags`, `placement` (floor / wall / surface / ceiling).
- **Seeding:** `server/services/catalogSeed.ts` (Zod-checked, used by `scripts/seedAssets.ts` and
  the integration tests) → the `Asset` table (`name`, `category`, `fileUrl`, `thumbnailUrl`,
  `metadata` JSON checked by `assetMetadataSchema` in `services/catalog.ts`: `dimensions`,
  `roomTypes`, `tags`, `placement`, `source`, `license`). No per-item author / source URL and no
  style field yet: the schema needs them for CC-BY items.
- **Recommender roles:** `server/services/recommender/rules.ts`, 39 roles (bed, nightstand,
  wardrobe, sofa, armchair, coffeeTable, tvStand, tv, rug, floorLamp, pendant, fridge, stove,
  kitchenSink, baseCabinet, wallCabinet, hood, diningTable, diningChair, toilet, basin, shower,
  bathtub, desk, officeChair, …). A catalog item fills a role by its tags. Coverage per role is
  the measure for sourcing.
- **Loading in the client:** `client/src/editor/scene/models.ts` uses a plain `GLTFLoader` with
  **no Draco, KTX2 or meshopt decoder**: compressed models will not load until it gets them. The
  KTX2 transcoder already ships for surfaces (`client/public/basis/`,
  `editor/scene/surfaceLibrary.ts`), and `client/public/textures/LICENSES.md` is the pattern for
  credits. Sizes come from catalog `dimensions` first, the GLB only as a fallback (P3.0,
  `pages/home/useAddFurniture.ts`), and every item's boundary is its box (`@xplor/home`
  `solids.ts`).
- **Budget:** e2e ceilings are 300 draw calls and 500k triangles (`e2e/look3d.spec.ts`); today's
  realism scene uses ~4k triangles with Kenney models. Realistic models are often 10k to 100k+
  triangles and several textures each, so **triangles, textures and download size per item are
  the new budget** to measure (`npm run perf:3d`, budget table in `continue-p3.md` "P3.5 results").
- The look baselines (`look3d`, `walk3d`, `dollhouse3d`) use Kenney models in
  `e2e/realismScene.ts`: replacing them re-baselines on purpose.

## Questions for the user (ask at the start; recommendations given)

1. **Storage (ASK USER in the plan).** Realistic, compressed models are ~0.5 to 2 MB each, so
   80 items ≈ 40 to 160 MB. Recommend: catalog models and thumbnails on R2 behind a public URL
   (F5 storage already has an R2 driver), the repo keeps the pipeline, the catalog JSON and the
   Kenney kit as the offline / test fallback. Alternative: keep in the repo with Git LFS.
2. **Pipeline tool.** Recommend a Node script with glTF-Transform (npm, runs on any Windows PC):
   normalise, measure, Draco + KTX2, write the catalog JSON; thumbnails rendered by three.js in
   headless Chrome (Playwright, the same renderer as the editor, so they match). Blender only where
   a model needs hand fixing.
3. **Sources and licences.** CC0 first (Poly Haven, then other CC0 sets); CC-BY allowed with an
   attributions page; nothing that forbids commercial use or redistribution. Confirm.
4. **The two styles and how they show.** Recommend modern + Scandinavian; a style filter in the
   furniture library (both views) and a project style that suggestions prefer, Kenney = "simple".
   Is the style per project, per room, or only a library filter?
5. **Swapping existing projects.** Projects already hold Kenney items: leave them as they are
   (recommended), or offer a "restyle" (stretch)?

## Answers (user, 2026-11-30)

1. **Storage: R2 behind a public URL.** Catalog models and thumbnails go to R2; the repo keeps the
   pipeline, the catalog JSON and the Kenney kit (offline / test fallback).
2. **Pipeline: as recommended** (taken as the default, not objected to): a Node script with
   glTF-Transform; thumbnails rendered by three.js in headless Chrome (Playwright); Blender only
   for hand fixes.
3. **Licences: CC0 first, CC-BY allowed** with author, licence and source URL per item and an
   attributions page; nothing that forbids commercial use or redistribution.
4. **Styles: one style per project that suggestions prefer, plus a style filter** in the furniture
   library (2D and 3D). Modern + Scandinavian; Kenney = "simple".
5. **Existing projects: offer a restyle** (pulled from the stretch into the minimum: its own step
   P5.5). Details to ask in that step: per room and / or whole project, what happens when the new
   piece doesn't fit (recommend: keep the old piece and report it), one undo for the whole restyle.

## Steps (each ends in a stop for review and commit)

| Step | Status | What |
|---|---|---|
| P5.0 Measure | ✅ done 2026-11-30 (see "P5.0 results") | coverage per role (script), per-item size / triangles / textures of today's catalog, baseline download and load time |
| P5.1 Loader + schema | ✅ done 2026-12-01 (see "P5.1 results") | Draco / KTX2 / meshopt in `models.ts`; per-item `author`, `license`, `sourceUrl`, `style` in the catalog and `Asset.metadata`; attributions page |
| P5.2 Pipeline | ✅ done 2026-12-01 (see "P5.2 results") | the repeatable script on 3 trial items, tested; thumbnails; per-item budget |
| P5.3 Sourcing | not started | curate items role by role, report gaps per role to the user |
| P5.4 Styles | not started | style tags + material sets; project style; library filter; suggestions prefer the style |
| P5.5 Restyle | not started | swap a room's / project's pieces for same-role pieces of a style, one `@xplor/home` command (one undo), same rules (no new conflict) |
| P5.6 Storage, budget, done | not started | catalog on R2 (public URL); budget per mode with real models; full DoD; docs |

## P5.0 results (2026-11-30)

Built (measuring only, no product change):
- `server/scripts/catalogFacts.ts` (+ 10 tests): `roleCoverage` (catalog items that fill each
  kit role per room type, with the recommender's own `fillsRole`; items without a size don't
  count, as in the recommender), `itemsWithoutRole`, `modelStats` (reads a GLB by hand, no
  dependency: file size, triangles the default scene draws, vertices, primitives, materials,
  textures, embedded image bytes, largest texture side for PNG / JPEG / KTX2, extensions),
  `spread`.
- `server/scripts/catalogReport.ts`, `npm run catalog:report [-- --json <file>]`: Markdown tables
  on stdout (no database).
- `client/perf/load.spec.ts` (project `load` in `playwright.perf.config.ts`): the realism scene
  opened 3 times with the cache off; furniture models / previews downloaded (files, bytes), the
  models' download window, time to `whenReady`.

**Role coverage (Kenney, 120 items):** the kits hold 39 roles in 56 (room type × role) slots.
3 slots have no item: dining / sideboard (the `console` items are hallway-only), other /
bookcase and other / pendant (no item lists room type `other`). 23 slots have one item only;
by role, 13 roles have a single item in the whole catalog (wardrobe = a closed bookcase, office
chair, plant, pendant, kitchen sink, microwave, bin, bathtub, mirror, monitor, keyboard, coat
stand, doormat). 83 items fill a role; 37 fill none (pillows, small plants, bar stools, kitchen
gadgets, ceiling fan, wall lamp, boxes, …): decor the suggestions never use. **Sourcing target:
at least 2 items per role and style for the high-weight roles, 1 for the rest.**

**Today's models (per item):**

| | min | median | p90 | max | total (120) |
|---|---|---|---|---|---|
| file size | 3.1 kB | 11.3 kB | 22.9 kB | 70.4 kB | 1.7 MB |
| triangles | 28 | 166 | 372 | 992 | 24,173 |
| primitives (draw calls) | 1 | 2 | 6 | 10 | 359 |
| materials | 1 | 2 | 4 | 6 | 287 |
| textures | 0 | 0 | 0 | 0 | 0 |
| preview file | 0.5 kB | 2.6 kB | 4.8 kB | 8.9 kB | 346 kB |
| preview side (px) | 11 | 93 | 176 | 258 | |

All 120 use `KHR_materials_unlit`, flat colours, no textures. Previews are drawn at the model's
scale (an 11 × 11 px mouse, a 258 px sofa): not one consistent thumbnail per item.

**Load baseline (`load`, P6000 headless, 1280 × 720, cache off, median of 3):** the realism scene
downloads 13 models (195 kB) and the library shows 29 previews (97 kB); the model downloads take
21 ms on localhost; ready (page open → everything loaded and drawn) 4.2 s (runs 5.2 / 4.2 /
3.9 s), almost all of it the Vite dev server's JS and shader compiling, not furniture.

**What this means for realistic models:** at 0.5 to 2 MB each the same 13 models would be 6.5
to 26 MB per open (33 to 130× today), 2.6 to 10 s at 20 Mbit/s, and one realistic piece
(10k to 100k triangles) costs what the whole Kenney scene does today. So the per-item budget in
P5.2 has to be tight. Proposal (to confirm with the trial items): **≤ 1 MB per GLB after Draco +
KTX2 (median ≤ 0.5 MB), ≤ 20k triangles (≤ 50k for a hero piece such as a sofa or bed), ≤ 1024
px textures, ≤ 3 materials; thumbnails 256 × 256 WebP, same camera and light for every item.**
Re-run `catalog:report` and `load` after P5.3 to compare.
**Decided by the user (2026-12-01):** a balance between quality and speed (it runs in a browser,
so speed matters, but quality shouldn't drop much). The numbers above are the starting target,
adjusted along the way as real models are measured.

Checks: server `npm run check` 263 passed + 5 skipped / 40 files (P3.5: 253 + 5 / 39);
client `npm run check` 310 tests / 47 files (unchanged; the new perf spec is typechecked and
linted, not part of the unit run); `catalog:report` and the `load` perf run as above. Not run:
`build`, `e2e`, `@xplor/home` (no product code changed).

## P5.1 results (2026-12-01)

Built:
- **Loader** `client/src/editor/scene/modelLoader.ts` (+ 5 tests): one shared three.js
  `GLTFLoader` (three's own, not three-stdlib's) with Draco (decoder copied into
  `client/public/draco/`, wasm only, fetched only when a file uses it), meshopt (bundled) and
  KTX2 (`DeferredKTX2Loader`: asks the GPU's formats on its first texture, from the 3D view's
  renderer, `setModelRenderer` in `EditorCanvas`, or a throwaway renderer when the 2D view
  measures a model). `models.ts` loads through it. A test keeps `public/draco` byte-equal to
  three's copy (as for `public/basis`).
- **Schema** (server): `services/catalog.ts` `STYLES` (`simple`, `modern`, `scandinavian`),
  `LICENSES` (CC0-1.0, CC-BY-4.0, CC-BY-3.0: the user's rule as code; NC / ND can't be
  entered), `creditSchema` (author, licence, https source page, optional title). The catalog
  file has `credit` and `styles` as defaults, each item may override them; `catalogProblems`
  refuses an item without a credit; `assetRows` is the pure seed rows; `Asset.metadata` and
  `/api/assets` items carry `styles` and `credit` (`[]` / `null` for rows seeded before). The
  Kenney file: credit "Furniture Kit 2.0" by Kenney, CC0-1.0, kenney.nl, style `simple`.
  `catalogInStep` (deep compare of rows and metadata) replaces the count / name checks of the
  integration and e2e setups, so a metadata change re-seeds the test database.
- **Credits page**: `GET /api/assets/credits` (public, `creditLines`: one line per work with
  the items made from it) and the client page `/credits` (`pages/Credits.tsx`, lazy, + 4
  tests), linked from the landing page footer; textures credited to ambientCG.
- Docs: docs/05 "Furniture catalog", `client/public/textures/LICENSES.md` (Draco decoder).

Checks: server `npm run check` 268 passed + 5 skipped / 40 files (P5.0: 263 + 5); client `npm run
check` 319 tests / 49 files (P5.0: 310 / 47), coverage 99.3 / 94.28 / 99.25 / 99.82 (unchanged);
`npm run build` OK (Editor3D chunk 231 kB, Credits 2.2 kB, `dist/draco/` present); `npm run e2e`
32/32 (6.4 min), every look / walk / dollhouse baseline matched unchanged (the Kenney models
load the same through the new loader). One client run had `Signup.test.tsx` time out while the
server check ran beside it; it passed alone and in the full run after.

Not verified yet: a real compressed (Draco / meshopt / KTX2) model loading in the browser. There
is no such file until the P5.2 pipeline makes one; its trial items get an e2e load check.

**Main database:** `npm run seed:assets` run 2026-12-01 with the user's yes: 120 Kenney rows
upserted with credit and styles, 0 removed. Checked afterwards: `catalogInStep` on main is true and
the credits list has one line (Kenney, 120 items).

## P5.2 results (2026-12-01)

Built:
- **Sources file** `server/scripts/catalog-sources.json` (`scripts/pipeline/sources.ts`, Zod,
  + tests): per item the facts a person decides (slug, name, category, room types, tags,
  placement, styles, `hero`) and where the model comes from (`polyhaven` id, or a `file` that
  must carry a credit); `fix.scale` / `fix.rotateY` for a model that needs a hand fix. Three
  trial items: `sofa_02` (hero), `modern_arm_chair_01`, `modern_coffee_table_01` (needs
  `rotateY: 90`, see below). Not seeded: the output waits for P5.3 / P5.6.
- **Pipeline** `npm run catalog:build` (server, `scripts/buildCatalog.ts`): Poly Haven
  download (`pipeline/polyhaven.ts`: public API, md5-checked, cached; credit = authors, CC0,
  asset page; stated size in mm turned to our axes); the model step (`pipeline/model.ts`,
  glTF-Transform 4.5): normalise (fix, base centre at the origin, node transforms baked into the
  meshes), dedup / prune / join by material / weld, measure (mm), simplify only over the triangle
  budget (meshoptimizer), KTX2 per texture kind, Draco; the budget (`pipeline/budget.ts`) and
  the catalog entries + report (`pipeline/entries.ts`, checked with the catalog file's own Zod
  schema, now exported from `services/catalogSeed.ts`). Output in `server/catalog-work/`
  (gitignored; also kept out of the server's tsc / ESLint / Prettier).
- **KTX2 without an external tool:** running the KTX-Software CLI unpacked from its installer
  (as in P2) was refused by the session's permission check, so the pipeline uses `ktx2-encoder`
  (MIT, Basis Universal as WASM, Apache-2.0) + `sharp` (decode / resize): plain npm, works on
  any Windows PC. P2's `client/scripts/encode-textures.mjs` still uses the CLI (unchanged).
- **Thumbnails + browser check** (client): `npm run catalog:thumbnails`
  (`playwright.catalog.config.ts`, only the Vite dev server; `catalog/thumbnails.spec.ts`) opens
  `catalog-thumbnail.html` (dev-only page, not in `dist/`) whose `editor/catalog/thumbnailPage.ts`
  loads each GLB through the editor's `createModelLoader` and renders it with RoomEnvironment,
  a sun and ACES from one fixed camera (`thumbnailView.ts`, + tests: 35° round from the front,
  24° up, fitted to the bounding sphere), 512 px scaled to a 256 px WebP. The spec fails on any
  page error or failed request, geometry not decoded, a texture not GPU-compressed, a size or
  origin more than 5 mm off the catalog entry. **This is the browser check P5.1 left open:
  Draco + KTX2 models load in Chrome through the editor's loader.**
- Dependencies (server, dev only): `@gltf-transform/core` / `extensions` / `functions` 4.5.1,
  `draco3dgltf` 1.5.9, `meshoptimizer` 1.3.0, `ktx2-encoder` 0.6.0, `sharp` 0.35.6; typings for
  `draco3dgltf` in `server/types/`.

Per-item budget, measured on the trial items: the texture side is now **per kind**
(`TEXTURE_SIZE`): colour 1024 px (ETC1S), normal maps **512 px** (UASTC + RDO + Zstandard),
roughness / metalness / AO **512 px** (ETC1S). Measured before choosing (sofa / armchair's two
maps / table, kB):

| map | 1024 px | 512 px |
|---|---|---|
| normal, UASTC (RDO 1) | 853 / 716 + 540 / 457 (~45 s each) | 240 / 184 + 161 / 112 (~12 s) |
| normal, ETC1S q192 | 189 / 161 + 108 / 92 | |
| roughness / AO, ETC1S | 170 / 163 + 106 / 144 | 62 / 56 + 37 / 55 |

With every map at 1024 the sofa was 1,173 kB and the armchair 1,823 kB (over the 1 MB budget).
Normal maps stay UASTC (ETC1S blocks show on normals, P2.3). The other budget numbers are
unchanged (≤ 1 MB per file, median ≤ 512 kB, ≤ 20k / 50k triangles, ≤ 3 materials).

Trial items (`catalog-work/out/report.md`; `npm run catalog:build` 1 min 20 s for the three,
downloads cached):

| item | size (m) | GLB | triangles | draw calls | textures (KTX2) | preview |
|---|---|---|---|---|---|---|
| sofa-tufted-leather (hero) | 1.81 × 0.71 × 0.82 | 453 kB | 2,728 | 1 | 436 kB (3) | 5 kB |
| armchair-oak-leather | 0.82 × 1.02 × 0.99 | 735 kB | 8,916 | 2 | 700 kB (6) | 7 kB |
| coffee-table-stone | 1.20 × 0.39 × 0.60 | 331 kB | 4,504 | 1 | 313 kB (3) | 6 kB |

Total 1.5 MB, median 453 kB: every item fits. In Chrome: 3/3, 6/6 and 3/3 textures
GPU-compressed, sizes within 5 mm of the measured ones, origin at the base centre, no page
errors. Geometry (Draco) is 17 to 35 kB, ~5 % of each file: textures are nearly the whole cost (Kenney today: 11 kB median,
no textures). Previews: same camera for every item, transparent background (looked at by eye:
textures right, fronts toward the camera).

Checks: server `npm run check` 297 passed + 5 skipped / 44 files (P5.1: 268 + 5 / 40; the
pipeline's 29 tests are new: model 12, budget + entries 8, Poly Haven 5, sources 4 — the server's coverage
floors cover `services/` etc., not `scripts/`); client `npm run check` 323 tests / 50 files (P5.1:
319 / 49), coverage 99.31 / 94.28 / 99.25 / 99.82 (P5.1: 99.3 / 94.28 / 99.25 / 99.82);
`npm run build` OK, neither the thumbnail page nor its code nor the 3D probe in `dist/`;
`npm run e2e` 32/32 (6.4 min), every baseline matched unchanged (no product code changed);
`npm run catalog:build` on the 3 items, exit 0. Not run: `@xplor/home` (unchanged), `perf:*`
(the editor's scene is unchanged: real models first enter it in P5.3 / P5.6).


- **The catalog licence is per file, not per item** (`source` / `license` at the top of
  `furniture-catalog.json`, copied into each `Asset.metadata`): P5.1 adds per-item author,
  licence and source URL (needed for CC-BY).
- **Room type `other` has no furniture at all**, so its kit (bookcase, pendant) is never
  suggested; and no sideboard for dining rooms. Fill with P5.3 (or tag existing items).
- The wardrobe role is filled by a closed bookcase (`bookcaseClosedDoors`): a real wardrobe is a
  sourcing priority.

- **Poly Haven has no modern or Scandinavian sofa (P5.2).** Its 85 furniture models hold five
  sofas, all vintage / classic (gothic, tufted Victorian leather, Chinese, painted wood). The
  trial sofa is marked `modern` only to exercise the pipeline; its style is decided in P5.4.
  Modern sofas, beds and wardrobes will need other sources (CC-BY, e.g. Sketchfab, via the
  `file` source with a credit): expect that in P5.3's gap report.
- **The size check caught a turned model.** `modern_coffee_table_01`'s glTF has its long side
  along z while Poly Haven states it along x, so it would stand sideways in front of a sofa
  (the coffee-table role faces the sofa). The pipeline reports "turned 90° from the source's
  size" until the item has a `fix.rotateY`; with `rotateY: 90` the long side is across.
- **Single-colour textures become material colours.** glTF-Transform's `prune` replaces a
  texture of one colour by the material's factor (a free saving); two identical images are
  merged by `dedup`. Found by the tests, not a problem.
- **A test caught a dual-package trap:** loading `KHRTextureBasisu` with `import()` while the
  writer used the static import gave two copies of the class under Vitest, and the file didn't
  declare `KHR_texture_basisu`. One static import now.
- Building is dominated by UASTC encoding (~12 s per 512 px normal map; ~45 s at 1024). 80
  items ≈ 25 to 30 min, downloads cached. Rebuilding only changed items (`--only <slug>`) is
  enough for now; a build cache keyed on the source's md5 could come later if it hurts.
- Headless Chrome on this PC logs ANGLE shader-compiler warnings (X4122) for three's shaders:
  harmless; the thumbnail check fails on errors only.
