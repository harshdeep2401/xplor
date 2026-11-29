// Shapes returned by the backend API.

export interface Project {
  id: string
  name: string
  type: '2d' | '3d'
  canvasWidth?: number
  canvasHeight?: number
  status?: string
  floorPlanUrl?: string | null
  thumbnailUrl?: string | null
  createdAt?: string
  updatedAt: string
}

// A background job as the API returns it (GET /jobs/:id).
export interface JobSummary {
  id: string
  status: 'pending' | 'processing' | 'completed' | 'failed'
  // 0–100 while it runs.
  progress: number
  // Set when a failed attempt is waiting to be retried, and when the job failed.
  errorMessage?: string | null
  metadata?: { wallCount?: number; roomCount?: number; method?: string } | null
}

// POST /projects/:id/upload-floor-plan answers 202 as soon as the image is stored.
// Detection runs in the background: follow `job` (GET /jobs/:id) until it ends.
export interface FloorPlanUploadResponse {
  project: Project
  job: JobSummary
}

// Outcome of a floor-plan import, handed to the 2D editor via router state so it
// can tell the user what happened.
export type ImportResult =
  | { status: 'completed'; wallCount: number }
  | { status: 'failed'; error: string }
  // A CAD (DXF) plan: exact geometry at its real scale, and what was left out.
  | { status: 'cad'; wallCount: number; notes: string[] }

// GET /api/system/status — the System Status page (pages/SystemStatus.tsx).
export interface AiRoute {
  via: 'cloudflare-tunnel' | 'direct'
  host: string
  cfRay: string | null
  cfColo: string | null
}

export interface AiCall extends AiRoute {
  at: string
  jobId: string
  ok: boolean
  httpStatus: number | null
  roundTripMs: number
  processingMs: number | null
  method: string | null
  error: string | null
}

export interface SystemStatus {
  checkedAt: string
  server: {
    ok: boolean
    host: string
    platform: string
    node: string
    startedAt: string
    uptimeS: number
  }
  database: { ok: boolean; latencyMs: number | null }
  ai: {
    reachable: boolean
    route: AiRoute
    roundTripMs: number | null
    error: string | null
    status: {
      ready: boolean
      error: string | null
      host: string
      runningIn: 'docker' | 'local'
      startedAt: string
      uptimeS: number
      detector: string
      device: string | null
      gpu: {
        name: string
        memoryUsedMb: number
        memoryTotalMb: number
        modelMemoryMb: number
      } | null
      model: { method: string; file: string; sizeMb: number; sha256: string } | null
      detectionsServed: number
      lastDetectionMs: number | null
      lastDetectionAt: string | null
    } | null
  }
  recentCalls: AiCall[]
}
