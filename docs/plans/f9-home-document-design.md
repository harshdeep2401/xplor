# F9 (revised): one home document for 2D and 3D, design for review

> Status: **approved 2026-11-28**: §10 decisions 1, 2, 3, 5 and 6 as recommended; **4 = block**
> (see §6: a wall change is rejected when it would leave an item in a wall or outside every room;
> only NEW conflicts are rejected, so conflicts that already exist, e.g. from migrated projects,
> don't freeze the plan). Progress: `docs/plans/continue-f9.md`. Replaces F9b of
> `f9-command-layer-design.md`. F9a (2D commands) is committed and is reused here.
>
> User decisions already made (2026-11-28): one combined document; furniture editable in 2D; a
> project reopens in the view last used (3D once it has been taken to 3D); migrate existing projects;
> the format allows several levels now (one level used for now).

## 1. Why

Today a project is two documents that only partly know about each other:

| | 2D: `Project.canvas` (canvas-v2, pixels) | 3D: `Scene` rows (scene-v1, metres) |
|---|---|---|
| Walls, doors, windows | source of truth | a copy, made by "Convert" on the server |
| Furniture, lights, materials | not there | source of truth |

So furniture never shows in 2D, a project always reopens in 2D, every 2D change needs a "Convert",
and an AI model would have to read and reconcile two files.

Established tools (Sweet Home 3D's `Home` model is open source; Planner 5D, Floorplanner and
RoomSketcher behave the same way) keep **one model of the home**, in real units, with 2D and 3D as two
views of it. Doors and windows are attached to a wall. 3D geometry is generated from the model and
never stored as a second truth. This design does the same.

## 2. The document: `home-v1`

A new contract, `contracts/home-v1.schema.json`. Everything is in **metres**. Plan coordinates are
`(x, y)` on the floor with +y pointing "down" the screen, like the 2D editor. In 3D, plan `(x, y)` is
world `(x, z)`, the same mapping scene-v1 uses today, so stored furniture positions carry over as is.

```jsonc
{
  "version": "home-v1",
  "levels": [
    {
      "id": "level-1",
      "name": "Ground floor",
      "elevation": 0,          // metres above the ground level (multi-floor later)
      "wallHeight": 2.7,       // default for walls on this level
      "walls":    [{ "id", "start": {x,y}, "end": {x,y}, "thickness", "curvature"?, "height"? }],
      "openings": [{ "id", "type": "door"|"window", "wallId", "offset" /* 0..1 along the wall */,
                     "width", "height", "sillHeight"?, "flip"? }],
      "labels":   [{ "id", "position": {x,y}, "text", "fontSize"? }],
      "items":    [{ "id", "name"?, "kind": "model"|"primitive", "source", "catalogId"?,
                     "baseSize": {x,y,z},
                     "position": {x, y, elevation},       // plan x/y + height above the floor
                     "rotation": {x,y,z}, "scale": {x,y,z},
                     "appearance"?: { "color"?, "textureUrl"? } }],
      "lights":   [{ "id", "type": "point"|"spot", "position": {x,y,elevation}, "color", "intensity" }]
    }
  ],
  "environment": { "ambient": { "color", "intensity" } },
  "trace": { "imageUrl"?, "pixelsPerMetre", "offset": {x,y}, "opacity"?, "visible"? }   // 2D only
}
```

**What is stored and what is derived.** The document holds only what a person (or an agent)
authored. Everything else is computed from it by one shared, pure function, `describeHome(doc)`:
- **Rooms**: floor polygons found from the walls (today's `weldWalls` + `detectRooms`), named by the
  label inside them, typed by `roomSemantics`. Each item's room (today's `roomId`) is derived the same
  way.
- **3D geometry**: wall meshes with cut-outs, floors, the default sun.
- **Issues**: furniture inside a wall or outside every room, an opening wider than its wall.

So the AI gets the document plus `describeHome` (rooms with names, types and areas, and what stands
in each), and it can't get out of sync, because nothing derived is stored.

**Scale (px/m) stops being document geometry.** Today walls are stored in pixels and px/m turns them
into metres, so calibrating changes every size. In `home-v1` sizes are metres and `trace.pixelsPerMetre`
only says how big the traced image is. The Calibrate tool and the top-bar scale field become one
command, `rescalePlan { factor }`, that scales the geometry and the trace image together. That's what
calibrating does today, and it stays undoable.

## 3. Storage and API

- **Schema change** (one Prisma migration, test branch first, main only through `db:deploy` with your
  yes): `Project.document Json?`, `Project.documentVersion Int @default(0)`,
  `Project.lastView String @default("2d")`.
- **One endpoint pair**: `GET /api/projects/:id/document`, and `PUT` with `{ document, version }`,
  answered `409 DOCUMENT_CONFLICT` when the version is stale (the same optimistic rule as scene saves
  today). The server validates the document against the contract (Ajv) and the shared rules. File
  links in it are signed on read and unsigned on save, as F5 does for scenes.
- **Retired after migration**: `PUT /api/projects/:id` canvas saving, `POST /:id/convert`,
  `GET/PUT /:id/scene`. Suggestions (`POST /:id/suggestions`) read the stored document.
- **Floor-plan import**: the job worker turns detection-v1 into level-1's walls and openings, scaled
  by the detected scale, and writes the document. The AI service is unchanged.
- **Old data is kept, not dropped**: `canvas`, `scalePixelsPerMeter`, `defaultWallHeightM` and the
  `Scene` table stay read-only until you decide to drop them (a later migration, ASK USER). That keeps
  a rollback possible.

## 4. Migration of existing projects

`server/scripts/migrateToHome.ts` uses a pure `legacyToHome(canvas, activeScene)`, which is
unit-tested on fixtures:
1. `normalizeCanvas(canvas)` gives canvas-v2. Divide by px/m for walls, openings and labels; the trace
   image keeps px/m.
2. The active scene-v1's `assets` become `items`: position `(x, z)` becomes plan `(x, y)` and `y`
   becomes `elevation`. Rotation, scale, baseSize and source are copied. The asset's material colour
   or texture becomes `appearance`. Point and spot lights carry over.
3. `lastView` is `3d` when the project has a saved scene or `type = '3d'`.
4. A 3D-only project (no walls) becomes a level with no walls; its saved grid size stays the editing
   area.

The script runs with `--dry-run` first and prints counts and any project it can't migrate, with the
reason. It's idempotent (it skips projects whose `document` is set). Order: the test branch, then main
right before deploying the code, with your explicit yes.

## 5. Shared code

`describeHome`, the room finder, the geometry builder and the command layer must run in the browser
(a live 3D view without a server round trip) and on the server (validation, suggestions, migration,
import). They move to a new `shared/home/` folder at the repo root, plain TypeScript with no
dependencies other than Zod, imported by both packages the way `contracts/ts/` is today. **To verify
first:** Vite and the server's `tsx` both import runtime code from outside their package (today only
types cross). If Vite refuses, the fallback is a small npm workspace package.

## 6. Commands (one set, used by both views)

F9a's machinery stays: pure `apply(doc, cmd) → { doc } | { rejected }`, history of
`{ command, before }`, previews for gestures, `batch`. It now runs on `home-v1`, in metres, and every
command names its `levelId`.

| Command | 2D | 3D |
|---|---|---|
| `addWalls`, `updateWall` (ends, thickness, curvature, height) | draw, drag ends, sidebar | — (walls locked in 3D, as today) |
| `addOpening`, `updateOpening` | door/window tools, drags, sidebar | — |
| `addItems` | catalog drop on the plan | toolbar, catalog drop, import, paste, suggestions |
| `transformItem { id, position?, rotation?, scale? }` | drag, rotate handle, arrow keys | gizmo (on release), nudge, panel |
| `updateItem { id, name?, appearance? }` | sidebar | properties panel |
| `addLabel`, `updateLabel` | label tool, sidebar | — |
| `addLight`, `updateLight` | — (shown as markers) | toolbar, panel |
| `moveObjects { ids, dx, dy }` | drag a selection | — |
| `removeObjects { ids }` | Delete | Delete |
| `setWallHeight`, `rescalePlan`, `setTrace`, `setAmbient` | top bar, Calibrate | panel |

**Rules in `apply`** (they hold for every source: mouse, keys, panels, suggestions, the AI):
- An opening always has an existing wall and fits within it. Moving or stretching a wall moves its
  openings with it (`offset` is relative). **Removing a wall removes its openings.** This is the rule
  you approved, and anchoring makes it exact.
- Doors and windows can only be placed on a wall. The tool snaps to the nearest wall; a placement with
  no wall nearby is rejected. Today a door can float freely and gets snapped on save.
- Items stay inside the editing area, and an item can't be moved to overlap another item. Both use
  the rotated `baseSize × scale` box, which is the approved F9 decision 4. Both views get this.
- A **wall** change (add, move, stretch, remove, thickness) never moves furniture, and is
  **rejected** when it would leave an item inside a wall, or leave an item that stood in a room
  outside every room ("homeless"; closing a NEW room never counts against furniture elsewhere).
  The reason names the items. Only new conflicts count: an item already in conflict doesn't block
  edits. The "outside every room" part applies only when the level has rooms (a plan-less 3D project
  has none). Existing conflicts are still listed by `describeHome(doc).issues` and highlighted.

## 7. The editor: one page, two views

- One route, `/editor/:projectId`, with a **2D / 3D toggle** in the top bar (as in Planner 5D). Both
  views share one loaded document and one undo history, so a change in either shows in the other at
  once, and Ctrl+Z undoes it from either view. `/editor/2d/:id` and `/editor/3d/:id` redirect there.
- The project opens in `lastView`; switching views saves `lastView`. "Convert to 3D" goes away: 3D is
  always current.
- **2D view** (Konva): walls, openings and labels as now. Furniture shows as its top-down footprint:
  the rotated `baseSize × scale` rectangle, with the catalog thumbnail where one exists, otherwise a
  plain shape with its name. Furniture can be selected, moved, rotated, deleted and edited in the
  sidebar. Lights show as small markers. The screen-to-metres conversion happens only in the tools
  and the rendering.
- **3D view** (R3F): `useHomeView(doc)` builds walls and floors from `describeHome`, and keeps a
  registry of item `Object3D`s by id. It creates new ones, disposes removed ones, and writes changed
  transforms and materials once, in one place. This is the approved F9b reconciler. The gizmo drags
  the live object as a preview and dispatches `transformItem` on release.
- Autosave sends the document (debounced, with the version). GLB/GLTF export keeps reading the 3D view.

## 8. Plan of work (stops for review)

| Step | What | Stop? |
|---|---|---|
| H1 | `home-v1` contract + generated types; `shared/home/` (types, `describeHome`, rooms, geometry, rules, commands, `apply`) with unit tests; `legacyToHome` on fixtures. Verify the cross-package import first. | **stop** |
| H2 | Prisma migration (test branch), document endpoints, signing, import job writes the document, suggestions read it; integration tests; migration script with dry run on the test branch. | **stop** |
| H3 | 2D view on the document: tools and sidebar emit `home-v1` commands, furniture footprints editable, issues highlighted. Component tests + Playwright. | **stop** |
| H4 | 3D view on the document (`useHomeView`, gizmo, panels, lights, suggestions, import), one editor page with the toggle and `lastView`, old routes redirect, old 3D state (`useHistory` cloning, `setObjects`) removed. Playwright journeys updated. | **stop** |
| H5 | Remove the retired endpoints and client paths; docs (`docs/05`, `contracts/README.md`, `.env.example` if needed); run the migration on main **only with your yes**, right before deploying. | **stop** |

Each step ends green: client and server `npm run check`, client build, e2e, `db:check-migrations`
where the schema changed.

Size: the largest workstream so far, about the size of F4–F6 together. Most of the 25 e2e journeys
change, because the editor pages merge and "Convert" goes away.

## 9. Not in this step

- More than one level in the UI (the format allows it; the UI shows level 1).
- Room floor and wall materials, ceilings and glass: that's realism (P2), and it adds fields to
  `home-v1` later.
- Collaboration, and server-side commands for the AI editor (P8). The commands are ready for both.
- Dropping the old columns and the `Scene` table (ASK USER, after the beta proves the migration).

## 10. Decisions needed

1. **Approve the design overall**: `home-v1` in metres, derived rooms and geometry (`describeHome`),
   shared code in `shared/home/`, old data kept read-only. *Recommended.*
2. **One editor page with a 2D/3D toggle** and a shared undo history, with the old routes redirecting.
   *Recommended: it's what makes "changes reflected in both" immediate.*
3. **Doors and windows must sit on a wall** (the tools snap; a placement away from any wall is
   rejected). *Recommended: the contract already requires it, and today's free doors are snapped on
   save anyway.*
4. **A wall change that leaves furniture in a wall or outside a room warns rather than blocks.**
   *Recommended: blocking a wall edit because of a chair would be frustrating.*
5. **Keep furniture's full 3D rotation** (2D shows and edits only the turn around the vertical).
   *Recommended: the migration loses nothing.*
6. **Retire canvas-v2 and scene-v1 as stored formats** after migration. Keep their schemas under
   `contracts/legacy/` for the migration script and the detection bridge's tests. *Recommended.*
