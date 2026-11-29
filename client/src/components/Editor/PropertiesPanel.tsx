// The 3D view's properties: the selected item or light from the home
// document, each change one command. Walls and floors belong to the plan:
// they're edited in the 2D view.
import type { ReactNode } from 'react'
import type { HomeCommand, Item, Level, Light, Placement } from '@xplor/home'
import NumberInput from '../ui/NumberInput'
import Button from '../ui/Button'

type Run = (command: HomeCommand) => boolean

type PropertiesPanelProps = {
  level: Level
  selectedId: string | null
  // The name of a selected wall or floor (null for anything else).
  structureName: string | null
  run: Run
  // A texture file onto an item (null takes it off).
  onTexture: (id: string, file: File | null) => void
  onEditIn2D: () => void
}

const DEG = 180 / Math.PI
const fieldClass =
  'w-full rounded-lg border border-solid border-line bg-field/60 p-2 text-sm text-ink outline-none focus:border-primary'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-solid border-line bg-surface-2 p-4">
      <h4 className="mb-2 text-sm font-medium text-ink-soft">{title}</h4>
      {children}
    </div>
  )
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <label htmlFor={id} className="block text-xs text-muted">
      {label}
      <div className="mt-1">{children}</div>
    </label>
  )
}

// X, height above the floor and Z (plan y), in metres.
function PositionFields({
  idPrefix,
  position,
  onChange,
}: {
  idPrefix: string
  position: Placement
  onChange: (patch: Partial<Placement>) => void
}) {
  return (
    <Section title="Position (m)">
      <div className="grid grid-cols-3 gap-2">
        <Field id={`${idPrefix}-x`} label="X">
          <NumberInput
            id={`${idPrefix}-x`}
            step={0.1}
            value={position.x}
            onChange={(x) => onChange({ x })}
            className={fieldClass}
          />
        </Field>
        <Field id={`${idPrefix}-height`} label="Height">
          <NumberInput
            id={`${idPrefix}-height`}
            min={0}
            step={0.1}
            value={position.elevation}
            onChange={(elevation) => onChange({ elevation })}
            className={fieldClass}
          />
        </Field>
        <Field id={`${idPrefix}-z`} label="Z">
          <NumberInput
            id={`${idPrefix}-z`}
            step={0.1}
            value={position.y}
            onChange={(y) => onChange({ y })}
            className={fieldClass}
          />
        </Field>
      </div>
    </Section>
  )
}

function ItemProperties({
  item,
  levelId,
  run,
  onTexture,
}: {
  item: Item
  levelId: string
  run: Run
  onTexture: PropertiesPanelProps['onTexture']
}) {
  const update = (patch: Extract<HomeCommand, { type: 'updateItem' }>['patch']) =>
    run({ type: 'updateItem', levelId, id: item.id, patch })
  const transform = (
    t: Pick<Extract<HomeCommand, { type: 'transformItem' }>, 'position' | 'rotation' | 'scale'>,
  ) => run({ type: 'transformItem', levelId, id: item.id, ...t })
  const size = (axis: 'x' | 'y' | 'z') => (item.baseSize[axis] * item.scale[axis]).toFixed(2)

  return (
    <>
      <Section title="Name">
        <input
          type="text"
          aria-label="Name"
          value={item.name ?? ''}
          onChange={(e) => update({ name: e.target.value || null })}
          className={fieldClass}
        />
      </Section>

      <Section title="Size">
        <p className="text-sm text-ink">
          {size('x')} × {size('z')} m, {size('y')} m tall
        </p>
      </Section>

      <Section title="Color">
        <div className="flex items-center gap-3">
          <input
            type="color"
            aria-label="Color"
            value={item.color ?? '#ffffff'}
            onChange={(e) => update({ color: e.target.value })}
            className="h-8 w-12 cursor-pointer"
          />
          {item.color && (
            <Button size="sm" variant="ghost" onClick={() => update({ color: null })}>
              Original color
            </Button>
          )}
        </div>
      </Section>

      <Section title="Texture">
        <input
          type="file"
          accept="image/*"
          aria-label="Texture image"
          onChange={(e) => {
            onTexture(item.id, e.target.files?.[0] ?? null)
            e.target.value = ''
          }}
          className="cursor-pointer text-sm text-ink-soft"
        />
        {item.textureUrl && (
          <button
            type="button"
            onClick={() => onTexture(item.id, null)}
            className="mt-3 cursor-pointer rounded-md border-0 bg-danger/90 px-3 py-1 text-xs font-semibold text-white hover:bg-danger"
          >
            Remove Texture
          </button>
        )}
      </Section>

      <PositionFields
        idPrefix="item"
        position={item.position}
        onChange={(patch) => transform({ position: { ...item.position, ...patch } })}
      />

      <Section title="Turn and scale">
        <div className="grid grid-cols-2 gap-2">
          <Field id="item-turn" label="Turn (°)">
            <NumberInput
              id="item-turn"
              step={15}
              decimals={0}
              value={item.rotation.y * DEG}
              onChange={(deg) => transform({ rotation: { ...item.rotation, y: deg / DEG } })}
              className={fieldClass}
            />
          </Field>
          <Field id="item-scale" label="Scale">
            <NumberInput
              id="item-scale"
              min={0.05}
              step={0.1}
              value={item.scale.x}
              onChange={(s) => s > 0 && transform({ scale: { x: s, y: s, z: s } })}
              className={fieldClass}
            />
          </Field>
        </div>
      </Section>
    </>
  )
}

function LightProperties({ light, levelId, run }: { light: Light; levelId: string; run: Run }) {
  const update = (patch: Extract<HomeCommand, { type: 'updateLight' }>['patch']) =>
    run({ type: 'updateLight', levelId, id: light.id, patch })
  return (
    <>
      <PositionFields
        idPrefix="light"
        position={light.position}
        onChange={(patch) => update({ position: { ...light.position, ...patch } })}
      />
      <Section title="Light">
        <Field id="light-intensity" label="Brightness">
          <NumberInput
            id="light-intensity"
            min={0}
            step={0.1}
            decimals={1}
            value={light.intensity}
            onChange={(intensity) => update({ intensity })}
            className={fieldClass}
          />
        </Field>
        <div className="mt-3 flex items-center gap-3">
          <input
            type="color"
            aria-label="Light color"
            value={light.color}
            onChange={(e) => update({ color: e.target.value })}
            className="h-8 w-12 cursor-pointer"
          />
          <span className="text-xs text-muted">Light color</span>
        </div>
      </Section>
    </>
  )
}

export default function PropertiesPanel({
  level,
  selectedId,
  structureName,
  run,
  onTexture,
  onEditIn2D,
}: PropertiesPanelProps) {
  const item = level.items.find((i) => i.id === selectedId)
  const light = level.lights.find((g) => g.id === selectedId)

  let body: ReactNode
  if (item) {
    body = <ItemProperties item={item} levelId={level.id} run={run} onTexture={onTexture} />
  } else if (light) {
    body = <LightProperties light={light} levelId={level.id} run={run} />
  } else if (structureName) {
    body = (
      <div className="rounded-xl bg-surface-2 p-4 text-sm text-muted">
        <div className="mb-1 font-medium text-ink">{structureName}</div>
        Walls and floors come from the plan. Change them in the 2D view; your furniture stays where
        it is.
        <Button size="sm" className="mt-3" onClick={onEditIn2D}>
          Edit in 2D
        </Button>
      </div>
    )
  } else {
    body = (
      <div className="rounded-xl bg-surface-2 p-4 text-sm text-muted">
        Select an object to see its properties.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <h3 className="mt-6 text-lg font-semibold text-ink">Properties</h3>
      {body}
    </div>
  )
}
