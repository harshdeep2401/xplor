import { Box, Plus, RefreshCw, Sparkles } from 'lucide-react'
import Button from '../ui/Button'
import { resolveServerUrl } from '../../services/serverUrl'
import {
  roomLabel,
  type FurnitureSuggestion,
  type RoomSuggestions,
  type SuggestionGroup,
} from '../../services/suggestions'

interface SuggestionsPanelProps {
  rooms: RoomSuggestions[] | null
  loading: boolean
  error: string | null
  roomId: string | null
  onRoomChange: (roomId: string) => void
  // One piece, or every piece of a group ("Add all"): one command either way.
  onAdd: (pieces: FurnitureSuggestion[]) => void
  onRefresh: () => void
}

function Thumb({ s, size = 'h-11 w-11' }: { s: FurnitureSuggestion; size?: string }) {
  return s.item.thumbnailUrl ? (
    <img
      src={resolveServerUrl(s.item.thumbnailUrl)}
      alt=""
      loading="lazy"
      className={`${size} shrink-0 rounded bg-white/5 object-contain`}
    />
  ) : (
    <Box className={`${size} shrink-0 p-1 text-muted`} aria-hidden="true" />
  )
}

// A group (P6.2): what's in it, a picture of each different piece, and "Add
// all" (one undo step).
function GroupCard({
  group,
  disabled,
  onAdd,
}: {
  group: SuggestionGroup
  disabled: boolean
  onAdd: (pieces: FurnitureSuggestion[]) => void
}) {
  // One picture per catalog item (a pair of matching nightstands shows one).
  const distinct = group.pieces.filter(
    (p, i) => group.pieces.findIndex((q) => q.item.id === p.item.id) === i,
  )
  return (
    <li
      aria-label={group.label}
      className="rounded-lg border border-solid border-primary/40 bg-surface-2 p-2"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-ink">{group.label}</div>
          <div className="text-xs text-muted">{group.reason}</div>
        </div>
        <Button
          size="sm"
          variant="primary"
          onClick={() => onAdd(group.pieces)}
          disabled={disabled}
          aria-label={`Add all: ${group.label}`}
          icon={<Plus className="h-4 w-4" aria-hidden="true" />}
        >
          Add all
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1" aria-hidden="true">
        {distinct.slice(0, 8).map((p) => (
          <Thumb key={p.item.id} s={p} size="h-8 w-8" />
        ))}
      </div>
    </li>
  )
}

// Furniture suggestions for one room of the plan: its groups first (a whole
// set in one click), then single pieces, each addable in one click. Everything
// lands on the spot the recommender picked. Used by the 2D and the 3D view.
export default function SuggestionsPanel({
  rooms,
  loading,
  error,
  roomId,
  onRoomChange,
  onAdd,
  onRefresh,
}: SuggestionsPanelProps) {
  const room = rooms?.find((r) => r.roomId === roomId) ?? rooms?.[0] ?? null
  const groups = room?.groups ?? []
  const singles = room?.suggestions ?? []

  return (
    <section aria-labelledby="suggestions-title" className="mb-6">
      <div className="mb-2 flex items-center justify-between">
        <h3
          id="suggestions-title"
          className="flex items-center gap-2 text-lg font-semibold text-ink"
        >
          <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
          Suggestions
        </h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={onRefresh}
          disabled={loading}
          title="Refresh suggestions"
          aria-label="Refresh suggestions"
          icon={
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          }
        />
      </div>

      {error ? (
        <p className="rounded-xl bg-surface-2 p-4 text-sm text-danger">{error}</p>
      ) : rooms === null ? (
        <p className="rounded-xl bg-surface-2 p-4 text-sm text-muted">Looking at your rooms…</p>
      ) : rooms.length === 0 ? (
        <p className="rounded-xl bg-surface-2 p-4 text-sm text-muted">
          Suggestions need rooms: draw closed rooms with walls. Drop a label like “Kitchen” in a
          room to tell XPLOR what it is.
        </p>
      ) : (
        <>
          <label className="mb-2 block text-xs text-muted" htmlFor="suggestions-room">
            Room
          </label>
          <select
            id="suggestions-room"
            value={room?.roomId ?? ''}
            onChange={(e) => onRoomChange(e.target.value)}
            className="mb-3 w-full rounded-lg border border-solid border-line bg-field/60 p-2 text-sm text-ink outline-none focus:border-primary"
          >
            {rooms.map((r, i) => (
              <option key={r.roomId} value={r.roomId}>
                {roomLabel(r, i)}
              </option>
            ))}
          </select>

          {groups.length === 0 && singles.length === 0 ? (
            <p className="rounded-xl bg-surface-2 p-4 text-sm text-muted">
              Nothing to add here — this room has what it needs, or there's no free space left.
            </p>
          ) : (
            <div className="max-h-96 space-y-3 overflow-y-auto">
              {groups.length > 0 && (
                <ul aria-label="Furniture sets" className="space-y-2">
                  {groups.map((g) => (
                    <GroupCard key={g.id} group={g} disabled={loading} onAdd={onAdd} />
                  ))}
                </ul>
              )}
              {singles.length > 0 && (
                <div>
                  {groups.length > 0 && (
                    <p className="mb-1 text-xs font-medium text-ink-soft">Single pieces</p>
                  )}
                  <ul aria-label="Single pieces" className="space-y-2">
                    {singles.map((s) => (
                      <li
                        key={`${s.role}-${s.item.id}`}
                        className="flex items-center gap-2 rounded-lg border border-solid border-line bg-surface-2 p-2"
                      >
                        <Thumb s={s} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm text-ink" title={s.item.name}>
                            {s.item.name}
                          </div>
                          <div className="text-xs text-muted">{s.reason}</div>
                        </div>
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => onAdd([s])}
                          disabled={loading}
                          aria-label={`Add ${s.item.name}`}
                          icon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        >
                          Add
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
