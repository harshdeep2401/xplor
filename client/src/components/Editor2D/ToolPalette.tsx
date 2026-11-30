import type { ReactNode } from 'react'
import { TOOLS, type Tool } from '../../pages/editor2d/types'

// The 2D editor's left side: the tools, then whatever the page adds below them
// (the furniture library).
export default function ToolPalette({
  activeTool,
  onSelect,
  children,
}: {
  activeTool: Tool
  onSelect: (tool: Tool) => void
  children?: ReactNode
}) {
  return (
    <div className="editor-sidebar left-sidebar">
      <div className="flex flex-col gap-1" role="toolbar" aria-label="Drawing tools">
        {TOOLS.map(({ tool, label, Icon, title }) => (
          <button
            key={tool}
            className={`tool-btn ${activeTool === tool ? 'active' : ''}`}
            onClick={() => onSelect(tool)}
            title={title}
            aria-pressed={activeTool === tool}
          >
            <Icon size={16} aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
      {children}
    </div>
  )
}
