import type { View } from '../../pages/home/useProjectHome'

const VIEWS: { view: View; label: string }[] = [
  { view: '2d', label: '2D' },
  { view: '3d', label: '3D' },
]

// The 2D / 3D switch in both editors' top bars: two views of one document.
export default function ViewToggle({
  view,
  onChange,
}: {
  view: View
  onChange: (view: View) => void
}) {
  return (
    <div
      role="group"
      aria-label="View"
      className="inline-flex shrink-0 rounded-lg border border-solid border-line bg-surface-2 p-0.5"
    >
      {VIEWS.map(({ view: v, label }) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          title={`Show the ${label} view`}
          onClick={() => view !== v && onChange(v)}
          className={`cursor-pointer rounded-md border-0 px-3 py-1 text-sm font-semibold ${
            view === v ? 'bg-primary text-white' : 'bg-transparent text-ink-soft hover:bg-white/5'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
