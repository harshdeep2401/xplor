// Storage keys: where each kind of file lives. Every key starts with a prefix
// that says whose it is (user or project), so a link can be refused for anyone else.

const safe = (name: string) => name.replace(/[^a-zA-Z0-9.\-_]/g, '_')

// A user's floor-plan upload.
export function floorPlanKey(userId: string, originalName: string): string {
  return `floor-plans/${userId}/${Date.now()}-${safe(originalName)}`
}

// A project's exported GLB (timestamped so each export is distinct).
export function glbKey(projectId: string): string {
  return `glb/${projectId}/${Date.now()}.glb`
}

// A model or texture the 3D editor imported from the user's disk.
export function projectFileKey(projectId: string, originalName: string): string {
  return `project-files/${projectId}/${Date.now()}-${safe(originalName)}`
}

// Prefixes of the keys a project may link to from its scene.
export const projectFilePrefix = (projectId: string) => `project-files/${projectId}/`
