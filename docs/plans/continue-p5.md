# Continue P5: catalog and styles (live handoff)

If a chat runs out of context, the next one starts here. Read `CLAUDE.md`, then
`docs/plans/product-plan.md` §2 and §P5, `docs/plans/continue-p3.md` (method, budget per mode),
then this file.

**State (2026-12-03): P5.0 to P5.6 done (P5 minimum complete; main database seeded 2026-12-03
with the user's yes: 120 Kenney + 95 realistic).** P5.3 built 95 realistic items (37 Poly Haven, 58
Sketchfab); P5.4 added the project style (home-v1 `style`), the library filter, style-first
suggestions and a floor + wall-paint set per style; P5.5 added restyle (one room or the whole
project, one undo step, kept pieces reported); P5.6 put the catalog on R2, seeded it (test
databases), made modern the default style and measured the budget with real models.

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

Answers (user, 2026-12-01):

6. Texture sizes per kind (P5.2: colour 1024, normal / data 512): **keep**.
7. **Sketchfab: allowed through its API for now, but not as a dependency**: "everything needs to
   be on my own db as well". Built as: a model is downloaded once (token in `server/.env`) and
   kept with its credit; builds never call Sketchfab again; the app serves only the built files
   from our own storage (R2, P5.6) and `Asset` rows.
8. **A third style, `classic`**, for vintage / traditional pieces (most of Poly Haven).

Answers for P5.4 (user, 2026-12-01; trade-offs discussed in chat first):

9. **Project style lives in the home document**: an optional `style` in home-v1 (added in place,
   as scene-v1's P2 fields were; old documents stay valid), set by an `@xplor/home` command (one
   undo, autosaved, both views, sent with suggestions). No `Project` column, no migration.
10. **Material set = floors + interior wall colour per style** in 3D (tiles shared); a project
    without a style keeps today's look.
11. **Suggestions: style first, then fallback**: per role, items of the project's style first, then
    `simple` (Kenney), then other styles (alternatives may be any style). No style = as today.
12. **Library filter starts on the project's style** (All when none), with **All always one click
    away** (and a hint when the filter hides matches).

Answers for P5.5 (user, 2026-12-01):

13. **Scope: both** "restyle this room" and "restyle the whole project".
14. **One undo step** for the whole restyle.
15. **Restyling the whole project also sets its style** (floors and paint change too);
    restyling one room leaves the project style as it is.
16. **A piece whose new version doesn't fit (or has no match in the style) stays as it is and
    is reported** after the restyle (e.g. "2 pieces kept: Sofa (no room for the modern one), Bed
    (no modern bed)"). Nothing is moved to another spot.

Answers for P5.6 (user, 2026-12-03):

17. **Storage setup:** the realistic catalog goes to the public bucket `xplor-catalog` (r2.dev
    address in `CATALOG_PUBLIC_URL`). User uploads stay on the local driver for now; a separate
    **private** uploads bucket is a deployment (P7) decision. All keys are rotated before going
    live (the R2 token's values were printed into a session by mistake; CLAUDE.md reminder).
18. **No project style = realistic pieces first** (option b; changes answer 11's "no style = as
    today"): suggestions in an unstyled project rank any modern / Scandinavian / classic piece
    before the Kenney kit. Asked because seeding the realistic items made every item rank the
    same without a style.
19. Don't cut anything short for the demo: deadline trade-offs are the user's call.
20. **Keep a default style** (refines 18): **modern** (best coverage of the three), applied to
    **new and unstyled** projects: a new project (empty, image import, DXF import) is stored in
    modern; an existing project without a style keeps its document but gets suggestions ranked
    as modern.
21. R2's CORS rule allows the e2e origin `localhost:5273` too (set by the user 2026-12-03).

## Steps (each ends in a stop for review and commit)

| Step | Status | What |
|---|---|---|
| P5.0 Measure | ✅ done 2026-11-30 (see "P5.0 results") | coverage per role (script), per-item size / triangles / textures of today's catalog, baseline download and load time |
| P5.1 Loader + schema | ✅ done 2026-12-01 (see "P5.1 results") | Draco / KTX2 / meshopt in `models.ts`; per-item `author`, `license`, `sourceUrl`, `style` in the catalog and `Asset.metadata`; attributions page |
| P5.2 Pipeline | ✅ done 2026-12-01 (see "P5.2 results") | the repeatable script on 3 trial items, tested; thumbnails; per-item budget |
| P5.3 Sourcing | ✅ done 2026-12-01 (see "P5.3 results") | curate items role by role, report gaps per role to the user |
| P5.4 Styles | ✅ done 2026-12-01 (see "P5.4 results") | style tags + material sets; project style; library filter; suggestions prefer the style |
| P5.5 Restyle | ✅ done 2026-12-01 (see "P5.5 results") | swap a room's / project's pieces for same-role pieces of a style, one `@xplor/home` command (one undo), same rules (no new conflict) |
| P5.6 Storage, budget, done | ✅ done 2026-12-03 (see "P5.6 results"); main database seeded 2026-12-03 | catalog on R2 (public URL); budget per mode with real models; full DoD; docs |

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
errors. Geometry (Draco) is 17 to 35 kB, ~5 % of each file: textures are nearly the whole
cost (Kenney today: 11 kB median, no textures). Previews: same camera for every item,
transparent background (looked at by eye: textures right, fronts toward the camera).

Checks: server `npm run check` 297 passed + 5 skipped / 44 files (P5.1: 268 + 5 / 40; the
pipeline's 29 tests are new: model 12, budget + entries 8, Poly Haven 5, sources 4; the
server's coverage floors cover `services/` etc., not `scripts/`); client `npm run check` 323 tests / 50 files (P5.1:
319 / 49), coverage 99.31 / 94.28 / 99.25 / 99.82 (P5.1: 99.3 / 94.28 / 99.25 / 99.82);
`npm run build` OK, neither the thumbnail page nor its code nor the 3D probe in `dist/`;
`npm run e2e` 32/32 (6.4 min), every baseline matched unchanged (no product code changed);
`npm run catalog:build` on the 3 items, exit 0. Not run: `@xplor/home` (unchanged), `perf:*`
(the editor's scene is unchanged: real models first enter it in P5.3 / P5.6).

## P5.3 results (2026-12-01)

Built:
- Style **`classic`** (`services/catalog.ts` `STYLES`; answer 8).
- **Sketchfab source** (`scripts/pipeline/sketchfab.ts`, + 6 tests): `from: { sketchfab: <uid> }`;
  licence from the API's slug and URL, only CC0 / CC-BY 3.0 / 4.0 (anything else refused);
  credit = author's display name, model page, title. The GLB is downloaded **once** with
  `SKETCHFAB_API_TOKEN` (`server/.env`; sent only to Sketchfab's download call, never to the
  file host, never printed) into `catalog-work/sources/sketchfab/<uid>/` with `source.json`
  (credit, licence, sha256 at download time); later builds read only that (answer 7).
  `.env.example` documents the token.
- **Kept builds:** each item's build is keyed on its sources entry + `model.ts` + the budget
  numbers it applies; `catalog:build` rebuilds only new / changed items (`--only`, `--force`)
  and re-renders only their thumbnails (one changed item: 30 s instead of ~40 min). A failed
  browser check drops the kept build so it is redone.
- Model step: specular / glossiness materials converted to metal / roughness (three.js shows
  them **white**: the teak sideboard); the simplifier retries with a looser error (0.2 %, 1 %,
  5 % of the mesh's radius) until the budget is met; the model is re-centred and **measured
  after** simplifying (the potted tree's leaves moved 1.5 cm: the browser check caught it).
- Hand fixes in the sources file: `fix.height` / `fix.width` (scale uniformly until that side
  measures so many metres: Sketchfab files come in cm, inches, mm, or normalised to 2 m),
  `textureSize` per item, `ignoreStatedSize`. A model whose largest side isn't 5 cm to 3.5 m
  is reported and kept out of `catalog.json` until fixed (it used to stop the run).
- Budget: **6 materials for a hero piece** (bed, sofa, shower, vanity), 3 for the rest (each
  material is a draw call).
- Report: **roles per style** table (Kenney + every built item; `catalogFacts.ts`
  `styleCoverage`, `catalogItems`) in `out/report.md`.
- Tests: pipeline 57 (P5.2: 29).

How the items were chosen (survey files in `catalog-work/survey/`, not committed): Poly
Haven's 522 models by role, Sketchfab's public search per gap role (downloadable CC0 / CC-BY,
≤ 60k faces, GLB, most liked first), picked by eye from contact sheets, then by each model's
real name and measured build. Dropped on the way: two "PSX style" low-fi pieces, a "Bedroom
Corner" scene, a duplicate shower (same model, two uploaders), a fridge modelled with its door
open (also 1.2 MB), pieces with 6 to 10 materials (curved hood, drawer unit, tripod lamp,
linear pendant, a 1.9 MB sofa), a chair that stays at 34.5k triangles. Hand fixes after
looking at every thumbnail: 6 turns (cube shelves, TV, both washers, sink unit, doormat,
sideboard), 27 sizes (e.g. a clawfoot bath in cm, a 70" TV in inches, a 4 km washer).
Relabelled: a "modern coffee table" 0.75 m tall is a dining table.

First pass: 81 items (37 Poly Haven, 44 Sketchfab), 35.9 MB, median 443 kB.

**Gaps round (user, 2026-12-01: "a short search for the high-weight roles"):** targeted
Sketchfab searches for fridge, stove, wardrobe, bathtub and the classic desk / office chair /
shower / kitchen sink; 16 picked, 14 kept (dropped: a 2.4 MB leather chair with 6 materials, a
writing desk that came without its textures); 11 size fixes, 2 turns. Nothing usable was found
for a classic shower or a classic kitchen sink. Found on the way: **animations** (a fridge's
door) kept nodes from being baked, and three.js measures a turned node's box loosely (4.4 cm
too big: the browser check failed): the model step now drops animations (catalog furniture is
static).

**Catalog built: 95 items** (37 Poly Haven CC0, 58 Sketchfab CC-BY), every one within the
budget and checked in Chrome (geometry decoded, every texture GPU-compressed, size and
origin, no page errors): **41.1 MB in all, median 428 kB**. Full build from scratch ~45 min;
one changed item ~30 s.

Roles per style (weight = the role's highest weight in any room; `simple` = Kenney):

| role | weight | simple | modern | scandinavian | classic |
|---|---|---|---|---|---|
| bed | 1 | 3 | 2 | 1 | 1 |
| desk | 1 | 2 | 1 | 1 | 1 |
| diningTable | 1 | 6 | 2 | 1 | 1 |
| fridge | 1 | 4 | 2 | 2 | 2 |
| sofa | 1 | 5 | 3 | 3 | 3 |
| toilet | 1 | 2 | 1 | 1 | 1 |
| kitchenSink | 0.95 | 1 | 1 | 1 | **0** |
| stove | 0.95 | 2 | 2 | 1 | 2 |
| basin | 0.9 | 2 | 1 | 2 | 2 |
| officeChair | 0.9 | 1 | 2 | 1 | 1 |
| diningChair | 0.85 | 5 | 3 | 4 | 2 |
| bathtub | 0.8 | 1 | 2 | 2 | 2 |
| shower | 0.8 | 2 | 1 | 1 | **0** |
| coffeeTable | 0.75 | 4 | 3 | 1 | 1 |
| nightstand | 0.7 | 3 | 1 | 2 | 2 |
| tvStand | 0.7 | 2 | 1 | 1 | **0** |
| baseCabinet | 0.6 | 2 | 1 | 1 | **0** |
| console | 0.6 | 2 | 1 | 1 | 1 |
| monitor | 0.6 | 1 | 1 | 1 | 1 |
| wardrobe | 0.6 | 1 | 2 | 2 | 2 |
| coatStand | 0.55 | 1 | 1 | 1 | 1 |
| mirror | 0.55 | 1 | **0** | **0** | 1 |
| tv | 0.55 | 2 | 2 | 1 | 1 |
| bookcase | 0.5 | 4 | 2 | 2 | **0** |
| armchair | 0.45 | 2 | 1 | 2 | 2 |
| doormat | 0.4 | 1 | 1 | 1 | 1 |
| hood | 0.4 | 2 | 1 | 1 | **0** |
| keyboard | 0.4 | 1 | 1 | 1 | **0** |
| rug | 0.35 | 4 | **0** | **0** | 1 |
| tableLamp | 0.35 | 2 | 1 | **0** | 1 |
| wallCabinet | 0.35 | 4 | **0** | 1 | 1 |
| bin | 0.3 | 1 | **0** | **0** | 1 |
| deskLamp | 0.3 | 2 | 1 | **0** | 1 |
| floorLamp | 0.3 | 2 | 1 | 1 | 1 |
| pendant | 0.3 | 1 | 1 | 1 | 1 |
| microwave | 0.25 | 1 | **0** | **0** | 1 |
| plant | 0.25 | 1 | 2 | 2 | 2 |
| sideboard | 0.25 | **0** | 3 | 2 | 2 |
| washer | 0.2 | 2 | 2 | 2 | 1 |

**Gaps left (no realistic item in that style; Kenney still fills the role):** high weight:
classic shower and classic kitchen sink only; lower: mirror, rug, microwave, bin (modern,
Scandinavian), wall cabinet (modern), table / desk lamp (Scandinavian), TV stand, base cabinet,
bookcase, hood, keyboard (classic). Many filled cells hold 1 item where the target for
high-weight roles was 2. **Decided by the user (2026-12-01): enough for now**; on to P5.4.
Also confirmed: 6 materials for a hero piece.

Checks: server `npm run check` 311 passed + 5 skipped / 45 files (P5.2: 297 + 5 / 44); client
`npm run check` 323 tests / 50 files (unchanged: a comment only); `npm run e2e` 32/32 (7.6
min), every baseline matched unchanged (the realistic items aren't seeded yet);
`npm run catalog:build` exit 0 (81 built and checked). After the gaps round: server `npm run
check` 312 passed + 5 skipped / 45 files (pipeline tests 58); `npm run catalog:build` exit 0,
95 built and checked in Chrome. Client and e2e not re-run (no client or product code changed
since the run above). Not run: `@xplor/home` (unchanged),
`perf:*` and the client build (no client code changed). Nothing seeded: the items reach the
database and R2 in P5.6.

## P5.4 results (2026-12-01)

Built:
- **Contract:** home-v1 gets an optional `style` (`simple` / `modern` / `scandinavian` /
  `classic`), added in place (answer 9); `contracts/ts` regenerated, `contracts/README.md`.
- **`@xplor/home`:** `styles.ts` (`STYLES`, `STYLE_NAMES`, `isStyle`; the compiler fails if the
  contract gains a style the list lacks); command `setStyle` (`null` clears; one undo step);
  `surfaceSet(style)`: each style's material set = its wall paint + wood floor (answer 10;
  tiles and the outside render shared); `homeToSceneV1` gives walls / floors the style's ids
  and only that style's base materials. No style and `simple` give exactly today's scene-v1
  (a test compares them). The server's catalog `STYLES` now comes from here (one list).
- **Suggestions** (`services/recommender/ruleBased.ts` `styleRank`, answer 11): per role,
  the home's style first, then `simple` (and rows without styles), then other styles;
  alternatives follow the same order. The controller passes `home.style`. No style = as before.
- **Client:** `components/Editor/StylePicker` ("Project style", No style + the four) above the
  furniture library in both views (2D `FurniturePanel`, 3D `Toolbar`), dispatching `setStyle`.
  `AssetList`: style filter (All + four), starting on the project style (All without one) and
  following it when it changes; "N more in other styles. Show all" when the filter hides
  matches; "No classic pieces yet." when a style has none (answer 12).
- **3D material sets:** surface specs for `wall-modern` / `-scandinavian` / `-classic` (the P2
  plaster in #ebecea / #f6f4ef / #e2d6c1) and three CC0 ambientCG floors: modern = smoked oak
  (WoodFloor062, colour desaturated × 0.35, 2 m tile), Scandinavian = ash (WoodFloor047, 1.3 m),
  classic = dark herringbone (WoodFloor014, 1.6 m; normal map 512 px: at 1024 it was 1 MB).
  Encoded by the new `npm run textures:encode` (server, `scripts/encodeSurfaces.ts`, the
  pipeline's ktx2-encoder + sharp; the KTX CLI isn't installed). Credits in
  `client/public/textures/LICENSES.md`. `HomeScene` rebuilds walls / floors when the style
  changes (it is in the structure key).
- **Textures load only for surfaces in use** (`SurfaceLibrary`): once a renderer is attached,
  a surface's maps load the first time a wall or floor uses it; a file shared by surfaces
  (each style's plaster) loads once.
- Tests: `@xplor/home` +4 (command, style sets, scene-v1 per style, names / guard); server +3
  (`styleRank`, a styled bedroom's bed per style and fallback, integration: styled home →
  Kenney fallback, unknown style 400; the document save test stores a style); client +4
  (filter, picker in both panels, `HomeScene` rebuild per style, lazy texture loading
  rewritten). e2e `style.spec.ts` (new): in 2D pick Modern → filter on Modern, "No modern
  pieces yet." + Show all, stored; Ctrl+Z → no style, stored; Classic → 3D shows Classic and
  its filter, kept after a reload; the realism scene with no style downloads oak / tile /
  plaster / render only, each style its own floor instead of the oak; baselines
  `style-{modern,scandinavian,classic}-living` (new).

Download of surface textures per open of the realism scene (it uses every surface):

| | before (all sets at attach) | after |
|---|---|---|
| no style / simple | 3.90 MB | 3.90 MB (a plan without kitchen or bathroom: 3.49, no tiles) |
| modern | | 3.98 MB |
| Scandinavian | | 3.90 MB |
| classic | | 3.81 MB |

Loading every set up front, as before, would now be 5.66 MB for every project.

Look (`style-*-living` vs `look3d` `living`): no style = today's oak and warm-white walls;
modern = grey smoked oak, cool-white walls; Scandinavian = pale ash, near-white walls;
classic = dark herringbone, warm beige walls. The colours and floors are my picks, for the
user to review (a look decision).

Checks: `@xplor/home` `npm run check` passed, coverage 98.83 / 93.36 / 100 / 99.76 (P3.5:
98.8 / 93.21 / 100 / 99.75); server `npm run check` 315 passed + 5 skipped / 45 files (P5.3:
312 + 5); client `npm run check` 326 tests / 50 files (P5.3: 323 / 50), coverage 99.32 /
94.48 / 99.27 / 99.82 (P5.3: 99.31 / 94.28 / 99.25 / 99.82); `npm run build` OK (Editor3D
232 kB, the new floors in `dist/textures/`, probe absent); `npm run e2e` 34/34 (7.5 min; P5.3:
32): every look / walk / dollhouse baseline matched unchanged (lazy texture loading changes
no picture), budget unchanged (overview 104 draw calls / 4,061 triangles, dollhouse 83 /
3,694), idle frames 0; the three style baselines are new (made in a separate
`style --update-snapshots` run, then matched in the full run). Not run: `perf:*` (no style
in the perf scenes; P5.6 measures real models per mode), `db:check-migrations` (no schema
change). Nothing seeded.

## P5.5 results (2026-12-01)

Built:
- **Planner** `server/services/restyle.ts` `planRestyle` (pure, + 9 tests), answers 13 to 16:
  - a piece is from the catalog by its `catalogId`, else by its model file (`source` =
    catalog `fileUrl`: migrated projects' pieces may have no `catalogId`); imported models and
    shapes are never touched;
  - its job is its recommender role (the first role of its room's kit it fills, else the
    first role anywhere); the new version is the style's piece for that role **closest in
    width + depth**, of that room type when the style has one, else any room type;
  - the new piece keeps the old one's id (selection stays), spot and turn, at its catalog size
    (scale 1); back-to-wall roles (wall / above / beside) keep the back edge, so a deeper bed
    doesn't go into the wall; the rest keep their centre; whatever stood on it (bottom within
    2 cm of its top) moves with its new top (the lamp on a taller nightstand);
  - pieces are done anchors first (kit order), each swap checked with `applyHomeCommand` on
    the home so far (no new conflict), plus "not shifted by the area rule" and "still in its
    room"; if it fails the next candidate is tried; none fits = **kept, "no room"**; the style
    has none for the role (or the piece fills no role, e.g. a pillow) = **kept, "no match"**;
  - the answer is ONE batch command (remove + add per piece, the lifts; `setStyle` too for the
    whole project, answer 15), or null when nothing changes; plus `swapped`, `kept` and
    `alreadyInStyle`.
- **API** `POST /api/projects/:id/restyle` (`controllers/restyleController.ts`, body
  `restyleBody`: home, style, optional roomId / levelId; 404 `ROOM_NOT_FOUND` /
  `LEVEL_NOT_FOUND`; owner only). Nothing is stored: the editor applies the command and
  autosaves (+ 3 integration tests).
- **Client:** `components/Editor/RestylePanel` ("Restyle furniture": Where = Whole project or
  a room of the level, To = a style, starting on the project style or Modern; Restyle button;
  the report under it) under the project style in both views; `pages/home/useRestyle` (fetch,
  dispatch the one command (the rules check it again, so an edit made meanwhile can't sneak
  past), report or toast); `services/restyle.ts` `restyleMessage` ("Restyled 3 pieces. 2
  pieces kept: Sofa (no room for the modern one), Bed (no modern bed).", five names then "and
  N more"; "Every piece is already modern."). + 6 tests.
- **e2e** `restyle.spec.ts`: realism scene in 3D, whole project to Modern → every piece kept
  (no modern piece in the e2e catalog), project style Modern and stored, pieces unchanged;
  Ctrl+Z → no style, stored; in 2D one room to Simple → "Every piece is already simple.", the
  project style stays.

Looked at by eye (screenshots from a throwaway spec, not kept): the panel sits under "Project
style" in the 3D toolbar and the 2D furniture panel; the report wraps in the panel.

Checks: server `npm run check` 327 passed + 5 skipped / 46 files (P5.4: 315 + 5 / 45; restyle
unit 9, integration 3); client `npm run check` 332 tests / 52 files (P5.4: 326 / 50), coverage
99.35 / 94.75 / 99.3 / 99.83 (P5.4: 99.32 / 94.48 / 99.27 / 99.82); `npm run build` OK (Editor3D
232 kB, Editor2D 342 kB); `npm run e2e` 35/35 (8.0 min; P5.4: 34), every look / walk / dollhouse / style baseline
matched unchanged (no scene change). Not run: `@xplor/home` check (unchanged),
`perf:*` (no scene change), `db:check-migrations` (no schema change). Nothing seeded.

**Not verified yet: a real swap in the browser.** The test and main databases hold the Kenney
kit only, so in e2e (and for the user today) a restyle to modern / Scandinavian / classic keeps
every piece with "no … match". The swaps are covered by the planner's unit tests (fake
catalog) and the client test (a served plan applied as one step). P5.6 seeds the realistic
items; a swap e2e belongs there.

## P5.6 results (2026-12-03)

Built:
- **Catalog on R2:** `npm run catalog:publish` (server, `scripts/publishCatalog.ts`, pure parts in
  `scripts/pipeline/publish.ts` + tests): the 95 built items' models and thumbnails (190 files,
  40.7 MB) are in the public bucket `xplor-catalog` under content-hashed names (immutable
  cache), each one checked over the public r2.dev address; re-running uploads nothing. It
  writes the committed `server/scripts/furniture-catalog-xplor.json` (source `xplor`,
  `baseUrl` = the public folder). Never deletes. User uploads stay on the local driver
  (answer 17).
- **Seeding both catalogs:** `seed:assets`, the integration and e2e setups read both catalog
  files (`CATALOG_FILES`); a catalog with a `baseUrl` links its files there. The test and e2e
  databases hold 215 items (120 Kenney + 95 realistic). **Main database seeded 2026-12-03
  with the user's yes** (`seed:assets`: 120 + 95 seeded, 0 removed).
- **Default style modern** (answers 18 and 20): `@xplor/home` `DEFAULT_STYLE` +
  `withDefaultStyle`; new projects (empty, 3D dialog, image import, DXF import) are stored in
  modern; `styleRank` ranks an unstyled home as modern.
- **Export with compressed textures:** both exporters use three's own `GLTFExporter` (three-stdlib's
  decompress shader calls the removed `LinearTosRGB`) with `setTextureUtils(WebGLTextureUtils)`
  (without it three rejects every KTX2 texture, so the GLB / GLTF export of any scene with P2
  surfaces or realistic furniture failed with a "Could not export" toast). Found by e2e.
- **e2e:** `restyle.spec` does a real swap (models load from R2 through the Draco / KTX2
  loader); `style.spec` starts on modern; `editor3d-keys` exports a restyled scene (28.5 MB
  GLB, textures as images) and copies a Kenney plant moved clear of the middle wall; specs
  that pick a Kenney piece by name show All styles first. R2 CORS allows `localhost:5173` and
  `:5273` (answer 21).
- **Perf:** `PERF_STYLE=modern|scandinavian|classic` restyles the realism scene through the
  real API before measuring (`perf/measure.ts`); `load` counts R2 files too.

Budget with real models (realism scene, Quadro P6000, 1920 × 1080 at 1×, `fps` project; median
fps, draw calls / triangles; Kenney measured the same day; restyle swapped 11 / 9 / 8 pieces):

| mode | Kenney | modern | Scandinavian | classic |
|---|---|---|---|---|
| High overview | 482 fps, 104 / 4,061 | 487, 96 / 152,452 | 478, 102 / 122,597 | 537, 89 / 132,755 |
| High inside | 571, 35 / 757 | 528, 34 / 26,196 | 526, 34 / 9,911 | 525, 34 / 23,288 |
| High walk mode | 394, 59 / 2,021 | 379, 52 / 5,023 | 375, 58 / 2,151 | 378, 52 / 42,264 |
| High dollhouse | 563, 93 / 3,874 | 500, 85 / 152,265 | 488, 91 / 122,410 | 557, 78 / 132,568 |
| Low overview | 787, 75 / 3,794 | 737, 68 / 152,189 | 695, 73 / 122,330 | 795, 61 / 132,492 |
| Low walk mode | 1,076, 40 / 1,874 | 982, 34 / 4,880 | 956, 39 / 2,004 | 1,074, 34 / 42,121 |

Every mode stays inside the e2e ceilings (300 draw calls, 500k triangles; worst 152k). p95
frame times 1.2 to 2.4 ms in all. GPU textures 34 (Kenney) → 62 to 66 (High).

Load (`load` project, 3 opens with the cache off, median; models from R2 over the internet,
the app on localhost):

| | models (13 files) | thumbnails | models' download window | ready |
|---|---|---|---|---|
| Kenney | 0.19 MB | 18 files, 76 kB | 26 ms | 3.8 s |
| modern | 4.02 MB | 20 files, 115 kB | 1.34 s | 4.4 s |
| Scandinavian | 3.84 MB | 20 files, 108 kB | 1.07 s | 5.0 s |
| classic | 4.37 MB | 21 files, 135 kB | 1.44 s | 4.9 s |

Checks: server `npm run check` 334 passed + 5 skipped / 47 files (P5.5: 327 + 5 / 46); client
`npm run check` 332 tests / 52 files, coverage 99.35 / 94.75 / 99.3 / 99.83 (unchanged);
`npm run build` OK (Editor3D 232 kB, Editor2D 342 kB); `npm run e2e` 35/35 (7.7 min), every
look / walk / dollhouse / style baseline matched unchanged; `@xplor/home` check 115 tests,
coverage 98.83 / 93.39 / 100 / 99.76; perf `load` + `fps` for Kenney and the three styles (above).
Not run: `fps-hidpi`, `perf:stability` (SwiftShader), a slower GPU or a phone (real models on
weak GPUs are unmeasured); `db:check-migrations` (no schema change).

## Findings

- **P5.6: the 3D Save button uploads a GLB copy of the scene** (existing behaviour, best effort).
  With realistic furniture the textures are written decompressed, so one Save uploads ~28 MB
  (Kenney scene: far less). Under the 50 MB cap, but heavy on a slow connection and on storage.
- **P5.6: the drop point of a dragged piece is the canvas centre's floor point**, which in the
  e2e two-room plan lies near the middle wall: a paste right next to it is refused ("would be
  inside a wall"), correctly.
- **P5.6: R2 CORS must list every frontend origin.** The deployed site's origin has to be added
  to the bucket's CORS rule at deployment (P7), or every realistic model falls back to a box.

- **P5.5: a restyle is planned on the home as sent.** An edit made while the plan is on its
  way is checked again on apply: if the plan no longer fits, the rules refuse it whole (a
  toast) and nothing changes; restyling again works.
- **P5.5: a swapped piece loses its own colour / texture and scale** (the new piece comes at
  its catalog size and materials), which is the point of a restyle; undo brings them back.
- **P5.5: the report stays in the view where the restyle ran** (each view has its own panel
  state); the change itself is in the document, so both views show it.

- **P5.4: the filter shows "No modern pieces yet."** until the realistic items are seeded
  (P5.6): today's database holds the Kenney kit only (`simple`). Suggestions in a styled
  project fall back to Kenney for the same reason.
- **P5.4: WoodFloor062 and WoodFloor014 state no real size** on ambientCG: the tiles (2 m /
  1.6 m) were set by eye from the plank / block count.
- **P5.4: a project style doesn't touch kitchens and bathrooms** (tiles shared, answer 10), nor
  the furniture already placed (that is P5.5's restyle).
- **P5.4: shortcuts are ignored while the style picker has focus** (as in any form field):
  Ctrl+Z right after choosing a style needs a click elsewhere first; the e2e blurs it.

- **The catalog licence is per file, not per item** (`source` / `license` at the top of
  `furniture-catalog.json`, copied into each `Asset.metadata`): P5.1 adds per-item author,
  licence and source URL (needed for CC-BY).
- **Room type `other` has no furniture at all**, so its kit (bookcase, pendant) is never
  suggested; and no sideboard for dining rooms. (P5.3: realistic bookcases and pendants list
  `other`, and dining sideboards exist in modern / Scandinavian / classic; Kenney still has none.)
- The wardrobe role is filled by a closed bookcase (`bookcaseClosedDoors`): a real wardrobe is a
  sourcing priority. (P5.3: two classic wardrobes; modern / Scandinavian in the gaps round.)

- **Poly Haven has no modern or Scandinavian sofa (P5.2).** Its 85 furniture models hold five
  sofas, all vintage / classic (gothic, tufted Victorian leather, Chinese, painted wood). The
  trial sofa was marked `modern` only to exercise the pipeline (it is `classic` since P5.3).
  Modern sofas, beds and wardrobes need other sources: P5.3 took them from Sketchfab (CC-BY,
  the `sketchfab` source).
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
- Building is dominated by UASTC encoding (~12 s per 512 px normal map; ~45 s at 1024): 81
  items ≈ 40 min from scratch, downloads cached. Since P5.3 only new or changed items are
  rebuilt (kept builds), so this cost is paid once.
- Headless Chrome on this PC logs ANGLE shader-compiler warnings (X4122) for three's shaders:
  harmless; the thumbnail check fails on errors only.

- **Realistic CC0 furniture is nearly all Poly Haven (P5.3)**, and Poly Haven has no bathroom
  fixtures, fridge, kitchen cabinets, hood, washer, wardrobe, office chair, monitor, keyboard,
  floor lamp, rug, coat stand or doormat. Sketchfab has almost nothing under CC0 for these, but
  plenty under CC-BY.
- **Sketchfab's most-liked results are often scenes or kits** (a whole bathroom, 20 rugs in one
  file), game props or off-topic (a search for "rug" returns rifles). Every pick must be a single
  piece, and its name read, not just its picture.
- Poly Haven's stated sizes can be wrong in the same way as the model (a 1.07 m microwave), so
  the size check passes them: plausible sizes per role need a human eye (or a per-role range,
  later).
