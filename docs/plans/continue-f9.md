# Continue F9: handoff (kept current while F9 is built)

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
