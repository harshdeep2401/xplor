import { Footprints, House, MousePointer2, type LucideIcon } from 'lucide-react'

// How the 3D view is looked at (P3): Edit (orbit, select and move things),
// Walk (first person at eye height, view-only) or Dollhouse (orbit from above
// with the ceilings and the walls in front cut away, editable as in Edit).
// Not stored: a project always opens in Edit.
export type SceneMode = 'edit' | 'walk' | 'dollhouse'

const MODES: { mode: SceneMode; label: string; title: string; Icon: LucideIcon }[] = [
  { mode: 'edit', label: 'Edit', title: 'Orbit around the home and edit it', Icon: MousePointer2 },
  {
    mode: 'walk',
    label: 'Walk',
    title: 'Walk through at eye height: WASD or arrows to move, Shift to go faster',
    Icon: Footprints,
  },
  {
    mode: 'dollhouse',
    label: 'Dollhouse',
    title: 'Look into the rooms from above: the ceilings and the walls in front are cut away',
    Icon: House,
  },
]

export default function SceneModeToggle({
  mode,
  onChange,
}: {
  mode: SceneMode
  onChange: (mode: SceneMode) => void
}) {
  return (
    <div
      role="group"
      aria-label="View mode"
      className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 gap-1 rounded-xl border border-solid border-line bg-surface/90 p-1 backdrop-blur"
    >
      {MODES.map(({ mode: m, label, title, Icon }) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          title={title}
          onClick={() => onChange(m)}
          className={`flex cursor-pointer items-center gap-1.5 rounded-lg border-0 px-3 py-1.5 text-xs font-semibold ${
            mode === m ? 'bg-primary text-white' : 'bg-transparent text-ink-soft hover:bg-white/5'
          }`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  )
}
