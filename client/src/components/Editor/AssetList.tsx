import { useState, useEffect } from 'react'
import { Box } from 'lucide-react'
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

function formatSize(d: CatalogAsset['dimensions']): string | null {
  if (!d) return null
  const cm = (m: number) => Math.round(m * 100)
  return `${cm(d.x)} × ${cm(d.z)} × ${cm(d.y)} cm`
}

const rowClass =
  'flex cursor-grab items-center gap-2 rounded-lg border border-solid border-line bg-field/50 p-2 hover:border-primary/60'

// The furniture catalog, searchable. Every row can be dragged (the payload is
// the catalog item as JSON, ASSET_DRAG_TYPE); with `onPick` a row is also a
// button that adds the item with a click.
export default function AssetList({
  query = '',
  onPick,
}: {
  query?: string
  onPick?: (asset: CatalogAsset) => void
}) {
  const [assets, setAssets] = useState<CatalogAsset[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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
  const shown = words.length ? assets.filter((a) => matches(a, words)) : assets

  if (shown.length === 0) {
    return (
      <div className="text-sm text-muted">
        {assets.length === 0
          ? 'The furniture library is empty.'
          : `Nothing matches “${query.trim()}”.`}
      </div>
    )
  }

  return (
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
  )
}
