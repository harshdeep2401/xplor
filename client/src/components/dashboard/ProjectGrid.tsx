import { Box, LoaderCircle, PencilRuler } from 'lucide-react'
import type { Project } from '../../types/api'

interface ProjectGridProps {
  projects: Project[]
  isLoading: boolean
  loadError: string | null
  onOpen: (project: Project) => void
}

// "Recent Works": loading, error and empty states, or one card per project.
export default function ProjectGrid({ projects, isLoading, loadError, onOpen }: ProjectGridProps) {
  if (isLoading) {
    return (
      <p className="dashboard-state">
        <LoaderCircle className="h-5 w-5 animate-spin text-primary" aria-hidden="true" /> Loading
        projects…
      </p>
    )
  }
  if (loadError) return <p className="dashboard-state dashboard-state-error">{loadError}</p>
  if (projects.length === 0) {
    return <p className="dashboard-state">No projects yet. Create one above to get started.</p>
  }

  return (
    <div className="projects-grid">
      {projects.map((project, index) => {
        const gradient = `gradient-${(index % 3) + 1}`
        const is3D = project.type === '3d'
        const dateString = new Date(project.updatedAt).toLocaleDateString()
        return (
          <div
            key={project.id}
            className="project-card"
            onClick={() => onOpen(project)}
            style={{ cursor: 'pointer' }}
          >
            <div className={`project-thumbnail ${gradient}`}>
              {is3D ? (
                <Box size={40} aria-hidden="true" />
              ) : (
                <PencilRuler size={40} aria-hidden="true" />
              )}
            </div>
            <div className="project-info">
              <h4>{project.name}</h4>
              <p>
                <span>{is3D ? '3D Project' : '2D Project'}</span>
                <span>{dateString}</span>
              </p>
            </div>
          </div>
        )
      })}
    </div>
  )
}
