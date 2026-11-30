import type { RenderQuality } from '../../editor/scene/lighting'

const OPTIONS: { quality: RenderQuality; label: string; title: string }[] = [
  { quality: 'high', label: 'High', title: 'Best look: soft contact shadows, sharper image' },
  { quality: 'low', label: 'Low', title: 'Faster: for slower computers' },
]

// The 3D view's render quality (High / Low), over the top right of the canvas.
// Remembered in this browser, not in the project (pages/editor3d/useRenderQuality).
export default function QualityToggle({
  quality,
  onChange,
}: {
  quality: RenderQuality
  onChange: (quality: RenderQuality) => void
}) {
  return (
    <div
      role="group"
      aria-label="Quality"
      className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-xl border border-solid border-line bg-surface/90 p-1 backdrop-blur"
    >
      <span className="px-2 text-xs text-muted">Quality</span>
      {OPTIONS.map((o) => (
        <button
          key={o.quality}
          type="button"
          aria-pressed={quality === o.quality}
          title={o.title}
          onClick={() => onChange(o.quality)}
          className={`cursor-pointer rounded-lg border-0 px-3 py-1.5 text-xs font-semibold ${
            quality === o.quality
              ? 'bg-primary text-white'
              : 'bg-transparent text-ink-soft hover:bg-white/5'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
