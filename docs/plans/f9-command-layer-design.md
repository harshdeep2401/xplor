# F9: Edit command layer, design for review

> Status: **approved 2026-11-23**, every §8 decision as recommended (1 yes, 2 yes, 3 invert, 4 yes,
> 5 defer, 6 remove attached windows after checking the converter, 7 split into F9a/F9b).
> Progress: see `docs/plans/continue-f9.md`.

## 1. Why, and what "done" means

Every change to a drawing (2D) or a scene (3D) becomes a typed, serialisable **command** applied by
one pure function. That gives:

- **Undo/redo that can't drift.** One command is one undo step, every time.
- **One door for every kind of change.** Mouse tools, keyboard shortcuts, panels, suggestions and,
  later, the conversational AI editor (P8) all dispatch the same commands, so they all obey the same
  rules.
- **Replayable edits.** A test (or an agent) can build a whole plan from a list of JSON commands.

Done when (from the plan): no editor state changes outside `apply`, undo/redo is command-based, and a
test drives a whole drawing by dispatching commands only.

## 2. How it works today (what changes)

| | 2D editor | 3D editor |
|---|---|---|
| State | `EditorElement[]` (plain data) in `useElementHistory` | `SceneObject[]`: live three.js `Object3D`s |
| Writes | `commit(next)` / `setElements` from 6 places (pointer tools, selection, sidebar, shapes) | `setObjects` from 8 places; the gizmo, nudge and room clamp **mutate `object3d` in place** |
| Undo | a snapshot of the whole array per commit | a `useEffect` that **deep-clones every Object3D** on each change |
| Not in undo | scale (px/m) and wall height (plain `useState`) | — |
| Save | elements → canvas-v2 | read back from the three.js objects → scene-v1 |

The 2D side is close already: its state is plain data. The 3D side is the real work, because the
three.js objects are both the state and the view.

## 3. The shape of a command layer (both editors)

```
client/src/editor/commands/
  plan/      2D: types.ts (union + Zod), apply.ts, apply.test.ts
  scene/     3D: types.ts, apply.ts, apply.test.ts, rules.ts (room bounds, collisions)
  history.ts shared: entries, undo/redo, batching (pure, tested)
```

**Commands are data.** Each is a discriminated union member, `{ type: 'moveElements', ids, dx, dy }`,
with a Zod schema. They carry **every value they need**: ids chosen by the caller, final snapped
coordinates, no clocks or random numbers inside `apply`. Replaying the same commands always gives the
same document.

**`apply(doc, command) → { doc } | { rejected: reason }`** is pure and total. A command that can't
apply (unknown id, invalid value, a move into a wall) is rejected with a reason and changes nothing.
It isn't an error, and it adds no undo step. An agent gets the reason back.

**Rules live in `apply`, interpretation lives in the tools.**
- *Tools* turn input into commands: snapping to walls, the Shift angle lock, "drag = move", "click
  with the Delete tool = remove".
- *Rules* hold for every source of change, so they sit in `apply`: room bounds, no overlapping
  furniture, structure locked in 3D, a window keeps its wall.

**The hook (one per editor) replaces today's state hooks:**

```ts
const editor = usePlanDocument()      // or useSceneDocument()
editor.doc                            // the document (plain data)
editor.shown                          // doc with the preview applied: what the canvas draws
editor.dispatch(cmd)                  // apply; on success, one undo step; returns the result
editor.preview(cmd | null)            // show a command's result without committing it
editor.undo() / redo() / canUndo / canRedo
editor.reset(doc)                     // a freshly loaded document; history starts here
```

**Previews replace "changes in progress".** Drawing a wall today pushes a half-built wall into the
state and commits whatever is there on mouse-up. With previews:
- while the mouse moves: `preview(addElements[wall to cursor])`
- on mouse-up: `dispatch(the same command)`

Dragging a selection works the same way: preview `moveElements(dx, dy)`, then dispatch it. The
document is never in an in-between state, and one gesture is always exactly one undo step.

**History** keeps `{ command, before }` per step. Undo restores `before`; redo re-applies `command`.
Documents are immutable plain data, so `before` shares structure with the current document and costs
little memory. The command list doubles as an edit log (for agents, debugging, and later
collaboration). Inverse commands were considered and not used: they are a second implementation of
every command, and a place to get undo wrong.

**`batch`** groups commands into one undo step (duplicate, "add this furniture group" from
suggestions v2). It applies all or nothing.

**Selection, tool, viewport, camera and hover are not document state**: they stay as they are and are
not undoable (as today).

## 4. 2D commands

Document: `{ elements: EditorElement[], pixelsPerMetre, wallHeight }`

| Command | Used by | Notes |
|---|---|---|
| `addElements { elements }` | wall/window drawing (on release), door, label, paste, duplicate | ids come with the elements |
| `removeElements { ids }` | Delete tool, Delete key | same as today: an attached window is not removed with its wall (flagged in §8.6) |
| `moveElements { ids, dx, dy }` | drag-move, arrow keys | `translateElements`, as today |
| `patchElement { id, patch }` | properties sidebar, Konva shape drags/resizes | patch validated against the element's own type; `id`/`type` can't change |
| `setScale { pixelsPerMetre }` | top bar field, Calibrate tool | **becomes undoable** (§8.2) |
| `setWallHeight { metres }` | top bar field | **becomes undoable** |
| `batch { commands }` | duplicate (add + nothing else today), future groups | one step |

The existing pure helpers stay and become the implementation: `translateElements`,
`duplicateElements` (the tool calls it to build the `addElements`), the snapping functions (tools).

## 5. 3D: the document becomes the source of truth

This is the main design choice. Today the three.js objects *are* the state, so a command layer would
either keep mutating them (and keep cloning whole scenes for undo) or invert that. **Proposal: invert
it.**

**Document = plain data in scene-v1 terms** (the contract already describes everything the user can
place):

```ts
interface SceneDoc {
  structure: SceneV1                 // walls, rooms, openings from the 2D plan: read-only in 3D
  assets: SceneV1Asset[]             // id, kind, source, transform, baseSize, colour/texture, name
  lights: SceneV1Light[]
}
```

Coordinates are scene-v1's absolute plan metres: the same numbers a save writes and an agent or the
server would use. The editor's recentring offset becomes a view concern.

| Command | Used by |
|---|---|
| `addAsset { asset }` | toolbar cube/sphere, catalog drop, file import (after upload), paste, suggestions |
| `removeAssets { ids }` | Delete key/button |
| `transformAsset { id, position?, rotation?, scale? }` | gizmo (on release), arrow-key nudge, properties panel |
| `renameAsset { id, name }` | properties panel |
| `setAssetColor { id, color \| null }`, `setAssetTexture { id, url \| null }` | properties panel |
| `addLight { light }`, `updateLight { id, patch }`, `removeLight { id }` | toolbar, properties panel |
| `batch { commands }` | suggestion groups, multi-delete later |

**Rules in `apply` (`rules.ts`), on data rather than meshes.**
- *Room bounds and collisions.* Each asset's box comes from `baseSize × scale`, rotated: the same box
  the model was fitted to. `keepInRoom` clamps a transform into the room, and a move that would
  overlap another asset is rejected, with `resolveMove`'s "touching is fine" tolerance.
- *Locked structure.* Walls and floors can't be targeted at all.

**The three.js scene becomes a view** (`useSceneView(doc)`, in `components/Editor/`): a registry of
`Object3D` by asset id, reconciled after each document change.
- New ids are created. Models load asynchronously, with a placeholder box at `baseSize` meanwhile.
- Removed ids are disposed.
- Changed transforms and materials are written to the existing object, **exactly once, in one place**.
  This retires the "never mutate inside a `setObjects` updater" rule.

**The gizmo.** TransformControls moves the live object while dragging, as a preview the view owns. On
release it dispatches `transformAsset` with the final values. If `apply` clamps or rejects it, the
view snaps the object to the document's value.
- During the drag, the existing collision feedback (stop at the last valid position) keeps running on
  the live object, so it feels the same as now.

**Undo** no longer clones three.js scenes: history holds plain documents.

**Save and load** become direct: `SceneDoc ↔ scene-v1`, with no reading back from meshes.
`editor/persist/sceneV1.ts` shrinks to that mapping. GLB/GLTF export keeps reading the three.js view,
which is what it exports anyway.

## 6. Plan of work (each step green: unit, component and the 25 Playwright journeys)

**F9a: 2D** (smaller, proves the pattern)
1. `editor/commands/history.ts` and `plan/` (types, Zod, `apply`), with unit tests per command and a
   test that builds the two-room plan from commands only and checks the canvas-v2 export.
2. `usePlanDocument` replaces `useElementHistory`, and scale and wall height move into the document.
3. Move each writer over: pointer tools (with previews), selection (delete, duplicate, nudge), sidebar
   patches, Konva shape drags, top bar, calibration. `setElements`/`commit` disappear.
4. Stop for review.

**F9b: 3D**
5. `scene/` commands, `rules.ts` (bounds and collisions on data), with unit tests.
6. `SceneDoc` and history; load and save through it.
7. `useSceneView` reconciler. Then move each writer over: toolbar, drop and import, paste, delete,
   nudge, gizmo, properties panel, lights, suggestions.
8. Remove `useHistory` (scene cloning) and `setObjects`. Stop for review.

## 7. What it does not do (yet)

- No server-side commands or JSON-Schema contract yet (§8.5).
- No collaboration (needs merge rules; the command log is the starting point).
- No change to canvas-v2 / scene-v1 contracts and no migration: documents save in today's formats.
- Behaviour stays as it is except where §8 says otherwise.

## 8. Decisions needed

1. **Approve the overall design**: pure `apply`, history of `{ command, before }`, previews for
   gestures, rules in `apply`. *Recommended.*
2. **Scale and wall height become undoable** (today, Ctrl+Z skips them, so a mistaken calibration can't
   be undone). *Recommended.*
3. **3D: the document is the source of truth and three.js is a view** (§5). The alternative is to keep
   three.js as the state and wrap today's mutations in commands with inverses. That is smaller, but it
   keeps whole-scene cloning for undo, and an agent's command would then depend on meshes being
   loaded. *Recommended: invert it.*
4. **Room bounds and collisions move into `apply`, computed from `baseSize × scale`** instead of the
   mesh's box, so every source of change, agents included, obeys them. Effect: a model whose mesh
   pokes outside its fitted box (rare: models are fitted to `baseSize`) is clamped by the fitted box.
   *Recommended.*
5. **Command schemas: Zod in the client now.** A JSON Schema in `contracts/` (shared with server and
   Python) waits until the AI editor (P8) needs commands to cross the network. *Recommended: defer,
   so the commands settle first.*
6. **Deleting a wall leaves its attached windows** (today's behaviour). Keep it, or make
   `removeElements` also remove windows attached to removed walls? *Recommended: remove them too:
   a window whose wall is gone has nothing to sit in (I haven't checked what the 3D converter does
   with one today; I will, before changing it). A small behaviour change, tested.*
7. **Split F9 into F9a (2D) and F9b (3D)**, each a separate review and commit. *Recommended: F9 is the
   largest workstream.*
