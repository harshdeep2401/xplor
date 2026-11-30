import type { ReactNode } from 'react'
import { Undo, Redo, Save, Footprints, Box, ArrowLeft } from 'lucide-react' // icons
import Button from '../ui/Button'

type NavbarProps = {
  projectName: string
  onSave: () => void
  onUndo: () => void
  onRedo: () => void
  canUndo?: boolean
  canRedo?: boolean
  // Enters walk mode at the home's walk start (P3.5; was "VR Preview").
  onWalkThrough: () => void
  onBack?: () => void
  // "Saved", "Saving...", "Error saving", "Not saved" (pages/home/useProjectHome).
  saveStatus?: string
  subtitle?: string
  // The 2D / 3D switch (components/Editor/ViewToggle).
  viewToggle?: ReactNode
}

export default function Navbar({
  projectName,
  onSave,
  onUndo,
  onRedo,
  onWalkThrough,
  canUndo = true,
  canRedo = true,
  onBack,
  saveStatus = '',
  subtitle,
  viewToggle,
}: NavbarProps) {
  const failed = saveStatus === 'Error saving' || saveStatus === 'Not saved'
  return (
    <nav className="flex items-center justify-between gap-4 border-0 border-b border-solid border-line bg-surface px-4 py-2 text-ink">
      {/* Left: Back + Logo + Project Name */}
      <div className="flex min-w-0 items-center gap-2">
        {onBack && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            title="Back to dashboard"
            aria-label="Back to dashboard"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
        )}
        <Box className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
        <span className="truncate text-lg font-semibold">{projectName}</span>
        {subtitle && (
          <span className="ml-2 whitespace-nowrap text-xs text-muted" title="Room size (metres)">
            {subtitle}
          </span>
        )}
        {viewToggle && <div className="ml-3">{viewToggle}</div>}
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-2">
        {saveStatus && (
          <span role="status" className={`mr-2 text-sm ${failed ? 'text-danger' : 'text-muted'}`}>
            {saveStatus}
          </span>
        )}

        <Button
          variant="ghost"
          size="sm"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          <Undo className="h-5 w-5" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
        >
          <Redo className="h-5 w-5" />
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={onSave}
          loading={saveStatus === 'Saving...'}
          icon={<Save className="h-4 w-4" />}
        >
          Save
        </Button>
        <Button
          size="sm"
          onClick={onWalkThrough}
          title="Walk through the home at eye height"
          icon={<Footprints className="h-4 w-4" />}
        >
          Walk through
        </Button>
      </div>
    </nav>
  )
}
