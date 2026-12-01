import { useState, useEffect } from 'react'
import { Box } from 'lucide-react'
import { STYLES, STYLE_NAMES, type Style } from '@xplor/home'
import apiClient from '../../services/apiClient'
import { getApiErrorMessage } from '../../services/errors'
import { resolveServerUrl } from '../../services/serverUrl'
import { assetsResponse, parseResponse, type CatalogAsset } from '../../services/apiSchemas'

// Drag-and-drop payload type: the dragged item as JSON (read by the 3D editor).
export const ASSET_DRAG_TYPE = 'application/x-xplor-asset'

// Does the asset match every word of the search (name, category, tags, rooms)?
function matches(asset: CatalogAsset, words: string[]): boolean {
  const haystack = [asset.name, asset.category, ...asset.tags, ...asset.roomTypes]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return words.every((w) => haystack.includes(w))
}

// Is the asset in this style? Rows seeded before P5.1 carry no style: Kenney, 'simple'.
function inStyle(asset: CatalogAsset, style: Style): boolean {
  return asset.styles.length ? asset.styles.includes(style) : style === 'simple'
}

type Filter = Style | 'all'

const chipClass = (on: boolean) =>
  `cursor-pointer rounded-md border-0 px-2 py-1 text-xs font-semibold ${
    on ? 'bg-primary text-white' : 'bg-white/5 text-ink-soft hover:bg-white/10'
  }`

function formatSize(d: CatalogAsset['dimensions']): string | null {
  if (!d) return null
  const cm = (m: number) => Math.round(m * 100)
  return `${cm(d.x)} × ${cm(d.z)} × ${cm(d.y)} cm`
}

const rowClass =
  'flex cursor-grab items-center gap-2 rounded-lg border border-solid border-line bg-field/50 p-2 hover:border-primary/60'

// The furniture catalog, searchable and filtered by style (P5.4: it starts on
// the project's `style`, All when there is none, and All is always one click
// away). Every row can be dragged (the payload is the catalog item as JSON,
// ASSET_DRAG_TYPE); with `onPick` a row is also a button that adds the item
// with a click.
export default function AssetList({
  query = '',
  style,
  onPick,
}: {
  query?: string
  style?: Style
  onPick?: (asset: CatalogAsset) => void
}) {
  const [assets, setAssets] = useState<CatalogAsset[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>(style ?? 'all')
  // A new project style starts the filter over on it.
  const [filterFor, setFilterFor] = useState(style)
  if (style !== filterFor) {
    setFilterFor(style)
    setFilter(style ?? 'all')
  }

  useEffect(() => {
    let cancelled = false
    apiClient
      .get<unknown>('/assets')
      .then(({ data }) => {
        const { assets } = parseResponse(assetsResponse, data, 'furniture list')
        if (!cancelled) setAssets(assets)
      })
      .catch((e) => {
        if (!cancelled) setError(getApiErrorMessage(e, 'Could not load the furniture library.'))
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (isLoading) {
    return <div className="text-sm text-muted">Loading furniture…</div>
  }

  if (error) {
    return <div className="text-sm text-danger">{error}</div>
  }

  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = words.length ? assets.filter((a) => matches(a, words)) : assets
  const shown = filter === 'all' ? found : found.filter((a) => inStyle(a, filter))
  const hidden = found.length - shown.length

  const chips = (
    <div role="group" aria-label="Style filter" className="mb-2 flex flex-wrap gap-1">
      {(['all', ...STYLES] as const).map((f) => (
        <button
          key={f}
          type="button"
          aria-pressed={filter === f}
          onClick={() => setFilter(f)}
          className={chipClass(filter === f)}
        >
          {f === 'all' ? 'All' : STYLE_NAMES[f]}
        </button>
      ))}
    </div>
  )
  // The filter hides pieces that would match: say so, with the way back to All.
  const showAll = hidden > 0 && (
    <div className="mb-2 text-xs text-muted">
      {hidden} more in other styles.{' '}
      <button
        type="button"
        onClick={() => setFilter('all')}
        className="cursor-pointer border-0 bg-transparent p-0 text-xs font-semibold text-primary underline"
      >
        Show all
      </button>
    </div>
  )

  if (shown.length === 0) {
    return (
      <>
        {chips}
        <div className="text-sm text-muted">
          {assets.length === 0
            ? 'The furniture library is empty.'
            : found.length === 0
              ? `Nothing matches “${query.trim()}”.`
              : `No ${STYLE_NAMES[filter as Style].toLowerCase()} pieces${words.length ? ' match' : ' yet'}.`}
        </div>
        {showAll}
      </>
    )
  }

  return (
    <>
      {chips}
      {showAll}
      <div className="max-h-96 overflow-y-auto">
        <div className="space-y-2">
          {shown.map((asset) => {
            const size = formatSize(asset.dimensions)
            const content = (
              <>
                {asset.thumbnailUrl ? (
                  <img
                    src={resolveServerUrl(asset.thumbnailUrl)}
                    alt=""
                    loading="lazy"
                    className="h-12 w-12 shrink-0 rounded bg-white/5 object-contain"
                  />
                ) : (
                  <Box className="h-10 w-10 shrink-0 text-muted" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <div className="truncate text-sm">{asset.name}</div>
                  {size && <div className="text-xs text-muted">{size}</div>}
                </div>
              </>
            )
            const drag = {
              draggable: true,
              onDragStart: (e: React.DragEvent) => {
                e.dataTransfer.setData(ASSET_DRAG_TYPE, JSON.stringify(asset))
                e.dataTransfer.effectAllowed = 'copy'
              },
            }
            return onPick ? (
              <button
                key={asset.id}
                type="button"
                className={`${rowClass} w-full text-left text-ink`}
                title="Click to add, or drag onto the plan"
                aria-label={`Add ${asset.name}`}
                onClick={() => onPick(asset)}
                {...drag}
              >
                {content}
              </button>
            ) : (
              <div key={asset.id} className={rowClass} title="Drag into the scene" {...drag}>
                {content}
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}
