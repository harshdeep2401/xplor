# `contracts/` — canonical data contracts

> **Read [`docs/`](../docs) before touching anything here.** These schemas are the
> load-bearing agreement between the client, the Node API, and the Python AI service.
> See [`docs/02-backend-architecture.md`](../docs/02-backend-architecture.md) §4 and
> [`docs/06-roadmap.md`](../docs/06-roadmap.md) Phase 2.

Formal [JSON Schema](https://json-schema.org/) (draft 2020-12) files, validated on every
read and write:

| File | What it describes | Produced by | Consumed by |
|------|-------------------|-------------|-------------|
| [`canvas-v2.schema.json`](./canvas-v2.schema.json) | Structured 2D floor-plan input (Path A) | 2D editor | the converter |
| [`scene-v1.schema.json`](./scene-v1.schema.json) | Canonical 3D scene (source of truth) | the converter + 3D editor | GLB/VR render, storage |
| [`home-v1.schema.json`](./home-v1.schema.json) | A project's home: the ONE document the 2D plan and the 3D scene are views of (F9; being introduced) | both editors, through `@xplor/home` commands | server storage, `describeHome`, `homeToSceneV1` |
| [`detection-v1.schema.json`](./detection-v1.schema.json) | Walls/rooms/doors/windows detected in a floor-plan image (Path B) | AI service (`POST /process-floor-plan`) | the detection → canvas-v2 bridge |

## The pipeline these contracts sit in

```
floor-plan image ──► detector ──► detection-v1 ──► bridge ──┐
                  (AI service)                              ▼
2D editor ───────────────────────────────────────────► canvas-v2 ──►  converter  ──► scene-v1 ──► GLB / VR (derived, regenerable)
                                                                   (deterministic)        ▲
                                                                             3D editor ────┘  (enriches assets / lighting / materials)
```

The **scene is canonical; GLB and VR are derived** and can always be regenerated from it
(`docs/01` §3). A change to either contract is a **versioned, breaking change** — bump the
version tag (`canvas-v2` → `canvas-v3`), never mutate a schema in place.

## home-v1 (F9: replacing stored canvas-v2 + scene-v1)

Design: [`docs/plans/f9-home-document-design.md`](../docs/plans/f9-home-document-design.md). Logic in
the shared package `@xplor/home` (`shared/home/`).

- Everything in **metres**. Plan points are `(x, y)` with +y down the screen (as in 2D); in 3D, plan
  `(x, y)` is world `(x, z)`, world `y` is up, the same mapping scene-v1 uses, so migrated furniture
  stays where it was.
- `levels[]` (one used for now): `wallHeight`, `walls` (centre lines, optional `curvature` and
  per-wall `height`), `openings` (by `wallId` + `offset` 0..1, `width` along the wall), `labels`
  (a label inside a room names it), `items` (furniture: `baseSize` × `scale`, bottom-centre at
  `position` = plan x/y + `elevation`, Euler XYZ `rotation` in world axes, optional `color` /
  `textureUrl`), `lights` (point/spot), and `area` (editing area of a level without walls).
- Stored: only what was authored. **Derived, never stored:** rooms (from the walls), the room each item
  stands in, conflicts, 3D geometry, the sun. `homeToSceneV1` gives the derived scene-v1.
- `trace` says how the project's floor-plan image (`Project.floorPlanUrl`) lies under the plan
  (image px per metre, offset); the image URL itself stays on the project.
- Until the H2–H5 steps land, projects are still stored as canvas-v2 + scene-v1 (below).

## Units & coordinate conventions

- **canvas-v2** — plan coordinates are in **canvas pixels** (origin top-left, +y downward,
  matching the 2D editor). `scale.pixelsPerMetre` converts them to metres. Vertical
  dimensions that have no pixel analogue (`wallHeight`, opening `height`/`sillHeight`) are
  given directly in **metres**.
- **scene-v1** — everything is in **metres**, right-handed **Y-up** (x = right, y = up,
  z = depth). The floor is `y = 0`. A canvas point `(px_x, px_y)` maps to floor
  `(px_x / pixelsPerMetre, px_y / pixelsPerMetre)` as `(x, z)`.
  - **Rooms** carry an optional `name` (the 2D label placed inside the room) and `type`
    (`living`, `bedroom`, `kitchen`, … — from the name, else guessed from area and shape).
  - **Assets** are placed objects: `kind` `model` (a GLB at `source`) or `primitive`
    (`source` = `cube`/`sphere`). A model is first fitted to `baseSize` metres with its
    bottom-centre at the origin, then `transform` is applied — so `position.y = 0` means
    standing on the floor and real size = `baseSize × scale`, whatever units the file used.
    `catalogId` points at the furniture catalog (`Asset` table); `roomId` is set by the
    server on save from the asset's position.
  - Positions are absolute plan coordinates (the 3D editor recentres the plan for display
    and converts back on save), so converting the 2D plan again keeps furniture in place.
- **detection-v1** — everything is in **source-image pixels** (origin top-left, +y
  downward). No real-world scale is applied; the bridge supplies it when producing
  canvas-v2. Walls are **centre-line segments** (two endpoints + `thickness`), never
  bounding boxes. Doors/windows are a **centre point** + `width` and get snapped to the
  nearest wall within 60 px; anything farther is dropped.
- Doors and windows are **parametric**: attached to a wall by id and positioned by a
  normalized offset along it (0 = start, 1 = end) — never free x/y. This is what makes the
  2D→3D conversion well-defined.

## Legacy canvas-v1 (still accepted on read)

The 2D editor **emits `canvas-v2`** (autosave via `client/src/editor/canvas/canvasV2.ts`), and new
projects are created with an empty `canvas-v2` (`emptyCanvas` in the server converter: 40 px/m, 2.7 m
walls, no walls yet). Older projects may still hold the original flat shape — *canvas-v1* — in `project.canvas`:

```jsonc
{ "elements": [
  { "id": "...", "type": "wall",   "startX": 0, "startY": 0, "endX": 300, "endY": 0, "thickness": 8, "curvature": 0 },
  { "id": "...", "type": "door",   "x": 120, "y": 0, "width": 40, "height": 80, "rotation": 0 },
  { "id": "...", "type": "window", "x": 200, "y": 0, "startX": 180, "startY": 0, "width": 60, "height": 40, "rotation": 0, "curvature": 0, "attachedWallId": "..." },
  { "id": "...", "type": "label",  "x": 50, "y": 50, "text": "Kitchen", "fontSize": 16 }
] }
```

`normalizeCanvas` (server converter) migrates it to `canvas-v2` — filling in the project's scale/wall
height and snapping free-xy doors/windows to the nearest wall — and passes `canvas-v2` through unchanged.
The detection bridge reuses the same path. 3D edits are saved as versioned `scene-v1` rows.

## Validation

- **Node API** — Ajv (draft 2020-12) in `server/services/converter/validate.ts` compiles these files
  directly: `canvas-v2` and `scene-v1` at both converter boundaries, and `detection-v1` on every AI-service
  response before the bridge runs.
- **Python AI service** — produces `detection-v1` through the Pydantic models in `Ai-service/app/schemas.py`;
  the schema can be checked there with `jsonschema` (e.g. in tests or when integrating a new detector).

These files are the single source; consumers load them rather than redefining the shape.

## TypeScript types (generated)

`contracts/ts/<contract>.ts` are **generated** from the schemas by `npm run contracts:types` in
`server/` (`server/scripts/contractTypes.ts`, using `json-schema-to-typescript`). They are committed
and must never be edited by hand: change the `.schema.json`, regenerate, commit both.
`npm run contracts:types -- --check` (part of the server's `npm run check`, and a CI step) fails when
they are out of date.

- **Server:** `server/services/converter/types.ts` re-exports them under converter names
  (`CanvasV2Wall`, `SceneAsset`, `DetectionWall`, …).
- **Client:** `client/src/types/contracts.ts` re-exports them (`CanvasV2Wall`, `SceneV1Asset`, …).

Both import them type-only, so nothing from `contracts/ts/` ends up in a bundle. The generator reads
a normalised copy of each schema: a `$ref` with a sibling `description` stays the referenced type,
`prefixItems` becomes a tuple, and `minItems`/`maxItems` are ignored (a polygon is `Vec2[]`).

## detection-v1: the swappable detector seam

`detection-v1` is the plug-and-play boundary for image detection. Any detector, whether the
trained segmentation model (`Ai-service/app/services/segmenter.py` + `vectorize.py`) or the
OpenCV heuristic (`opencv_detecter.py`), must return this shape from `detect(image_bytes)`. Nothing downstream changes when
the detector is swapped. The schema mirrors the Pydantic `DetectionResult` in
`Ai-service/app/schemas.py`, and the two must be changed together. The companion
`metadata` envelope (`method`, image size, timings, counts) is defined under
`$defs/metadata`; set `method` to the detector's name.
