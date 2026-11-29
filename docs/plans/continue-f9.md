# Continue F9: handoff (F9 is DONE; kept for the record)

**F9 finished 2026-11-29.** Main database: `db:deploy` applied `20261128120000_home_document`
(2026-11-29, user's yes, direct host). `npm run home:migrate -- --db=main` dry run: 70 projects, 70
would migrate, 1 note ("The saved 3D scene is in an old format; its furniture was not carried over"),
0 can't migrate. `--apply` run 2026-11-29 (user's yes): 70 migrated; a re-run reports 70 already
migrated. Next work: P1 in
`docs/plans/product-plan.md` (not started).

If a chat runs out of context, the next one starts here. Read `CLAUDE.md`, then
`docs/plans/f9-command-layer-design.md` (the approved design), then this file.

## Decisions (approved 2026-11-23, all as recommended)

1. Pure `apply(doc, cmd) → { doc } | { rejected }`, history of `{ command, before }`, previews for
   gestures, rules in `apply`, tools only interpret input.
2. Scale (px/m) and wall height are document state in 2D: undoable.
3. 3D: a plain `SceneDoc` (scene-v1 terms) is the source of truth; three.js is a view reconciled
   from it (`useSceneView`).
4. Room bounds and collisions in `apply`, from `baseSize × scale` (rotated box).
5. Command schemas: Zod in the client only; a `contracts/` JSON Schema waits for P8.
6. `removeElements` also removes windows attached to a removed wall. First check what the
   server converter does with a window whose wall is gone, and note it here.
7. F9a (2D) then STOP for review/commit; F9b (3D) then STOP.

## Revision (2026-11-28): one home document

F9a is committed. The user then chose ONE combined document for 2D + 3D instead of the original
F9b: furniture editable in 2D; reopen in the last view (3D once taken to 3D); migrate existing
projects; levels in the format now (one used). Design draft: `docs/plans/f9-home-document-design.md`
(**approved 2026-11-28**; §10.4 = BLOCK wall changes that create new furniture conflicts; the
rest as recommended). Work H1–H5, stop after each. The original F9b (§5–6 of
`f9-command-layer-design.md`) is superseded. The approved "removing a wall removes its openings"
falls out of anchored openings in `home-v1`.

### Home-document steps (H1–H5)

| Step | Status | Notes |
|---|---|---|
| H1 contract + `shared/home` + `legacyToHome` | ✅ done 2026-11-28 (shared check 74 tests, client check 223, build, e2e 25/25, server check 223 + 5 skipped, Docker image builds and loads the package); committed | `@xplor/home` = own npm package (a bare `shared/` can't resolve `zod`/`vitest`), linked `file:../shared/home` into client + server; Vite `resolve.dedupe: ['zod']`; CI `shared` job + install-first in client/server jobs; Dockerfile + compose `shared` build context. 74 tests in shared, 3 in server (`converter/home.test.ts`, Ajv vs the generated output). Client `editor/commands/history.ts` re-exports the shared history. |
| H2 server storage + endpoints + migration script | ✅ done 2026-11-29 (shared 77 tests, server check 235 + 5 skipped, coverage floors met, db:check-migrations, client 223, build, e2e 25/25); committed | Migration `20261128120000_home_document` (3 columns + `lastView='3d'` for 3D/scene projects) on the TEST branch only. `services/home.ts` (load/derive/save/sign, `LEGACY_WRITE`), `controllers/homeController.ts`, `PUT /:id/view`, suggestions accept `home`, `services/homeMigration.ts` + `npm run home:migrate`. Contract: `baseSize`/`scale` must be > 0 (`size3`). The user's dev servers were stopped (with permission) to regenerate Prisma; their dev server on MAIN will fail on project queries until `db:deploy`. |
| H3 2D view on the document | ✅ done 2026-11-29 (shared 79, server 236 + 5 skipped + coverage, client 212 + coverage floors raised to 98/91/98/99, build, e2e 26/26); committed | The 2D editor edits the home document in metres (`pages/home/useHomeDocument`, `editor/plan2d`, `planView.ts`, rewritten editor2d hooks + Konva shapes + sidebar; furniture footprints + light markers, editable). `trace` always present (board px/m). Server `saveHome` mirrors to canvas + active Scene for the old 3D editor. Deleted `editor/canvas/*`, `editor/commands/*`, `usePlanDocument`. Found+fixed: pointer points carried the stage `scale` key (strict schemas refused new walls); paste of furniture overlapped the original (paste step now clears it); stale-closure race on keyboard shortcuts (listener reads a ref). New e2e journey: furniture in 2D. Not in H3: adding furniture from 2D, windows drawn bowed on curved walls. |
| H4 3D view on the document + one editor page | ✅ done 2026-11-29 (shared 79, server 236 + 5 skipped, client 216 + coverage 99.1/93.6/99.1/99.8 → floors raised to 99/93/99/99, build, e2e 27/27); committed | `/editor/:projectId` (`pages/EditorPage`) with a 2D/3D switch, one document + undo history, opens in `lastView`; old routes redirect. 3D: `editor/home3d/homeScene.ts` reconciles three.js from the document (reconcile runs inside the canvas so handles and objects change in one render: fixed a 'TransformControls: object not in scene graph' error on delete); handles preview + commit `transformItem`/`updateLight`; toolbar/drops/suggestions/import/panel/keys dispatch commands; free spot nearest the drop (`freeSpotNear`). World coords = plan coords (no recentring). New 3D project stores an empty home of the chosen size. Deleted: old `useHistory`/`setObjects` state, `editor/persist`, `actions`, `lights`, `collision`, `room`, `objectMeta`, `LightsFromObjects`, `useSceneDocument`, `Convert to 3D`. Not in H4: the server's scene/convert endpoints and `LEGACY_WRITE` (H5). |
| H5 retire the legacy writes | ✅ done 2026-11-29 (shared 79, server 217 + 5 skipped + coverage floors met, client 216 + coverage, build, e2e 27/27); committed | Removed `PUT /projects/:id` (canvas), `POST /:id/convert`, `GET/PUT /:id/scene`, `LEGACY_WRITE` and the canvas/scene mirror in `saveHome`; suggestions take `home` only; the import job writes the document (bridge canvas → `legacyToHome`) and 'has a plan' = the home has content. File/GLB endpoints moved to `controllers/projectFilesController.ts`. Server converter: `convertToScene`, `detectRooms`, `carryOverEditorContent` deleted (`@xplor/home` derives scenes); tests read canvases via `converter/testing.ts`. `Project.canvas` and `Scene` kept read-only for un-migrated projects (dropping them = a user decision). Project responses no longer carry `canvas`. |

H1 decisions taken along the way (in the design doc): a level `area` for wall-less levels; block
rule = no NEW blocking conflict + no wall change leaving a housed item homeless (closing a room never
counts against furniture elsewhere); `rescalePlan` also scales item positions (not sizes), opening
widths and label sizes; item colour/texture live on the item (scene-v1 materials are derived).
Missing `baseSize` in old assets → 1 m with a migration note (count them in H2's dry run before
running it on real data).

## Progress

| Step | Status | Notes |
|---|---|---|
| F9a.1 `editor/commands/history.ts` + `plan/` (types, Zod, apply, tests) | ✅ done | 17 tests incl. whole plan from commands → canvas-v2 |
| F9a.2 `usePlanDocument` replaces `useElementHistory`; scale/height in doc | ✅ done | `useElementHistory.ts` deleted; `useProject2D` loads via `reset(PlanDoc)`, autosaves `doc` |
| F9a.3 move writers: pointer (previews), selection, sidebar, shapes, top bar, calibration | ✅ done | no `setElements`/`commit` left; `drawing.ts` ids now `crypto.randomUUID()` |
| F9a.4 checks + report, STOP | ✅ done (2026-11-28) | client check 223 tests, build, e2e 25/25, server check 220 (+5 skipped). Awaiting user review/commit |
| F9b.5–8 | after F9a is committed | |

## Findings

- Decision 6 check: the server converter isn't the issue. The client's `toCanvasV2` re-attaches a
  window whose wall is gone to the NEAREST remaining wall (however far), so an orphaned window jumps
  into an unrelated wall. But `stretchWindow` sets `attachedWallId` only for curved walls; straight-
  wall windows (and all doors) have none. So the approved cascade covers curved-wall windows only.
  ASK the user at the F9a review: also remove openings lying on a removed wall geometrically?
- F6 race found in the F9a e2e run (`account.spec.ts` logout): logout revokes the session at once, a
  request still in flight then gets 401, apiClient's 401 handler hard-reloaded to `/login`, and the
  reload aborted the logout response, so its Set-Cookie (clear) never landed. Fixed with a
  "signing out" flag in `services/session.ts` (`beginSignOut`, reset by `setSession`); unit test in
  `services.test.ts`; account spec 18/18 with `--repeat-each 3`.
- `drawing.ts` ids are `${type}_${Date.now()}`: two in one millisecond collide, which `addElements`
  rejects. Switch to `crypto.randomUUID()` (ids are opaque).

## Working notes

- Baseline before F9 (2026-11-23): client 34 files / 204 tests, e2e 25/25, server 219 tests.
- 2D writers today: `pages/editor2d/usePlanPointer.ts` (draw wall/window via setElements then
  commit on mouse-up; door/label commit; drag-move; delete tool), `useSelection.ts` (delete,
  duplicate, patch, nudge), `useElementHistory.ts` (`patchElement`), `components/Editor2D/
  PropertiesSidebar.tsx` (`onPatch`), `components/Editor2D/shapes/Openings.tsx` (`onChange` drags),
  `Topbar2D.tsx` + `useProject2D.ts` (`setPixelsPerMetre`, `setWallHeight`), `useMeasureTools.ts`
  (calibration → setPixelsPerMetre).
