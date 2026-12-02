import { useMemo, useState } from 'react'
import { Paintbrush } from 'lucide-react'
import { STYLES, STYLE_NAMES, isStyle, levelRooms, type Level, type Style } from '@xplor/home'
import Button from '../ui/Button'
import { inputClass } from '../ui/Field'
import { roomLabel } from '../../services/suggestions'
import type { RestyleState } from '../../pages/home/useRestyle'

// Restyle (P5.5), under the project style in both views: swap one room's or the
// whole project's furniture for pieces of a style that do the same job. One
// undo step. Pieces that don't fit (or have no match in the style) stay and are
// listed in the report. Restyling the whole project also sets its style.
export default function RestylePanel({
  level,
  projectStyle,
  restyle,
}: {
  level: Level
  projectStyle: Style | undefined
  restyle: Pick<RestyleState, 'restyle' | 'busy' | 'report'>
}) {
  const rooms = useMemo(() => levelRooms(level), [level])
  const [roomId, setRoomId] = useState('')
  // null = follow the project's style (Modern when it has none).
  const [chosen, setChosen] = useState<Style | null>(null)
  const style = chosen ?? projectStyle ?? 'modern'
  // A room that went away (walls changed) falls back to the whole project.
  const where = rooms.some((r) => r.id === roomId) ? roomId : ''

  return (
    <div className="mb-3 flex flex-col gap-2 rounded-lg border border-solid border-line p-2">
      <p className="text-xs font-medium text-ink-soft">Restyle furniture</p>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Where
        <select
          value={where}
          onChange={(e) => setRoomId(e.target.value)}
          className={`${inputClass} py-1.5`}
          aria-label="Restyle where"
        >
          <option value="">Whole project</option>
          {rooms.map((r, i) => (
            <option key={r.id} value={r.id}>
              {roomLabel(r, i)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        To
        <select
          value={style}
          onChange={(e) => isStyle(e.target.value) && setChosen(e.target.value)}
          className={`${inputClass} py-1.5`}
          aria-label="Restyle to"
        >
          {STYLES.map((s) => (
            <option key={s} value={s}>
              {STYLE_NAMES[s]}
            </option>
          ))}
        </select>
      </label>
      <Button
        size="sm"
        className="w-full justify-center"
        loading={restyle.busy}
        onClick={() => void restyle.restyle(style, where || null)}
        icon={<Paintbrush className="h-4 w-4" />}
        title={
          where
            ? 'Swap this room’s furniture; the project style stays'
            : 'Swap every room’s furniture and set the project style'
        }
      >
        Restyle
      </Button>
      {restyle.report && (
        <p role="status" className="text-xs text-ink-soft">
          {restyle.report}
        </p>
      )}
    </div>
  )
}
