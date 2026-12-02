import { useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import type { Style } from '@xplor/home'
import AssetList from '../Editor/AssetList'
import StylePicker from '../Editor/StylePicker'
import { inputClass } from '../ui/Field'
import type { CatalogAsset } from '../../services/apiSchemas'

// The furniture library in the 2D view (under the tools): search it, click an
// item to add it in the middle of the view, or drag it onto the plan. Where it
// lands and whether it fits is the page's business (pages/home/useAddFurniture).
// The project's style (P5.4) sits above it and starts its filter; the
// restyle controls (P5.5) under the style.
export default function FurniturePanel({
  onPick,
  style,
  onStyleChange,
  restyle,
}: {
  onPick: (asset: CatalogAsset) => void
  style: Style | undefined
  onStyleChange: (style: Style | null) => void
  // The restyle controls (P5.5), under the style.
  restyle?: ReactNode
}) {
  const [query, setQuery] = useState('')
  return (
    <section
      aria-label="Furniture"
      className="mt-4 border-0 border-t border-solid border-line pt-3"
    >
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Furniture</h4>
      <StylePicker style={style} onChange={onStyleChange} />
      {restyle}
      <div className="relative mb-2">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          placeholder="Search…"
          aria-label="Search furniture"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={`${inputClass} pl-8`}
        />
      </div>
      <p className="mb-2 text-xs text-muted">Click to add, or drag onto the plan.</p>
      <AssetList query={query} style={style} onPick={onPick} />
    </section>
  )
}
