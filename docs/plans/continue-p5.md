# Continue P5: catalog and styles (live handoff)

If a chat runs out of context, the next one starts here. Read `CLAUDE.md`, then
`docs/plans/product-plan.md` §2 and §P5, `docs/plans/continue-p3.md` (method, budget per mode),
then this file.

**State (2026-11-30): not started. P3 minimum is closed (P3.0 to P3.5, see `continue-p3.md`).
First thing in the new chat: ask the user the questions below (with the recommendations), agree
the steps, write the answers here, then start P5.0.**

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

## Proposed steps (to agree; each ends in a stop for review and commit)

| Step | Status | What |
|---|---|---|
| P5.0 Measure | not started | coverage per role (script), per-item size / triangles / textures of today's catalog, baseline download and load time |
| P5.1 Loader + schema | not started | Draco / KTX2 / meshopt in `models.ts`; per-item `author`, `license`, `sourceUrl`, `style` in the catalog and `Asset.metadata`; attributions page |
| P5.2 Pipeline | not started | the repeatable script on 3 trial items, tested; thumbnails; per-item budget |
| P5.3 Sourcing | not started | curate items role by role, report gaps per role to the user |
| P5.4 Styles | not started | style tags + material sets; library filter; suggestions prefer the style |
| P5.5 Storage, budget, done | not started | R2 if chosen; budget per mode with real models; full DoD; docs |

## Findings

(none yet)
