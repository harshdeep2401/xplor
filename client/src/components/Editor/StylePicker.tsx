import { STYLES, STYLE_NAMES, isStyle, type Style } from '@xplor/home'
import { inputClass } from '../ui/Field'

// The project's style (P5.4, home-v1 `style`), above the furniture library in
// both views: suggestions prefer it, the library starts filtered to it, and the
// 3D floors and wall paint follow it. Changing it is one undo step.
export default function StylePicker({
  style,
  onChange,
}: {
  style: Style | undefined
  onChange: (style: Style | null) => void
}) {
  return (
    <label className="mb-3 flex flex-col gap-1 text-xs font-medium text-ink-soft">
      Project style
      <select
        value={style ?? ''}
        onChange={(e) => onChange(isStyle(e.target.value) ? e.target.value : null)}
        className={`${inputClass} py-1.5`}
        title="Suggestions prefer it; floors and wall paint follow it in 3D"
      >
        <option value="">No style</option>
        {STYLES.map((s) => (
          <option key={s} value={s}>
            {STYLE_NAMES[s]}
          </option>
        ))}
      </select>
    </label>
  )
}
