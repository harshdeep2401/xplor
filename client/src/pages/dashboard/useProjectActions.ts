import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { emptyHome } from '@xplor/home'
import apiClient from '../../services/apiClient'
import { getApiErrorMessage } from '../../services/errors'
import { toast } from '../../components/toast/toast'
import type { FloorPlanUploadResponse, JobSummary, Project } from '../../types/api'
import { importResultFromJob } from './importResult'
import { PollTimeoutError, pollJob } from './pollJob'

export interface Create2DInput {
  name: string
  canvasWidth: number
  canvasHeight: number
}

export interface Create3DInput {
  name: string
  gridWidth: number
  gridLength: number
  height: number
}

// Creating projects from the dashboard, then opening the right editor. One
// action runs at a time (`isCreating` disables the dialogs).
export function useProjectActions() {
  const navigate = useNavigate()
  const [isCreating, setIsCreating] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  // The detection job while an import runs (null otherwise).
  const [importJob, setImportJob] = useState<JobSummary | null>(null)
  // Stops waiting for a job when the dashboard is left.
  const leaving = useRef(new AbortController())
  useEffect(() => {
    const controller = new AbortController()
    leaving.current = controller
    return () => controller.abort()
  }, [])

  const create2D = async ({ name, canvasWidth, canvasHeight }: Create2DInput) => {
    setIsCreating(true)
    try {
      const { data } = await apiClient.post<{ project: Project }>('/projects', {
        name,
        canvasWidth: Number(canvasWidth),
        canvasHeight: Number(canvasHeight),
        type: '2d',
      })
      navigate(`/editor/${data.project.id}`)
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Could not create the project. Please try again.'))
    } finally {
      setIsCreating(false)
    }
  }

  const create3D = async ({ name, gridWidth, gridLength, height }: Create3DInput) => {
    setIsCreating(true)
    try {
      const { data } = await apiClient.post<{ project: Project }>('/projects', {
        name,
        canvasWidth: Number(gridWidth),
        canvasHeight: Number(gridLength),
        type: '3d',
      })
      // The room it starts as: an empty home of the chosen size and wall
      // height. Best effort: without it the project opens at its canvas size.
      const document = emptyHome({
        wallHeight: Number(height),
        area: { width: Number(gridWidth), length: Number(gridLength) },
      })
      await apiClient
        .put(`/projects/${data.project.id}/document`, { document, version: 0 })
        .catch(() => {})
      navigate(`/editor/${data.project.id}`)
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Could not create the project. Please try again.'))
    } finally {
      setIsCreating(false)
    }
  }

  // Path B: create a 2D project, upload the plan image, and open the editor. The
  // server answers as soon as the image is stored and detects the walls in the
  // background, so follow the job until it ends. A failed detection still opens
  // the editor: the image is stored, so the user can trace it by hand.
  const importFloorPlan = async (name: string, file: File | null) => {
    if (!file) {
      setImportError('Choose a floor-plan image first.')
      return
    }
    const { signal } = leaving.current
    setIsCreating(true)
    setImportError(null)
    setImportJob(null)
    let projectId: string | null = null
    let uploaded = false
    try {
      const { data: created } = await apiClient.post<{ project: Project }>('/projects', {
        name,
        type: '2d',
      })
      projectId = created.project.id

      const form = new FormData()
      form.append('floorPlan', file)
      const { data } = await apiClient.post<FloorPlanUploadResponse>(
        `/projects/${projectId}/upload-floor-plan`,
        form,
      )
      uploaded = true
      setImportJob(data.job)

      const job = await pollJob(
        async () => (await apiClient.get<{ job: JobSummary }>(`/jobs/${data.job.id}`)).data.job,
        { onUpdate: setImportJob, signal },
      )
      navigate(`/editor/${projectId}`, { state: { importResult: importResultFromJob(job) } })
    } catch (error) {
      if (signal.aborted) return
      // The upload itself was rejected (bad file type, too large…): don't leave
      // an empty project behind. Once uploaded, the project stays: the job may
      // still finish.
      if (projectId && !uploaded) {
        await apiClient.delete(`/projects/${projectId}`).catch(() => {})
      }
      setImportError(
        error instanceof PollTimeoutError
          ? 'Detection is taking longer than expected. The project is in your list; open it in a minute.'
          : getApiErrorMessage(error, 'Upload failed. Please try again.'),
      )
    } finally {
      if (!signal.aborted) {
        setIsCreating(false)
        setImportJob(null)
      }
    }
  }

  return {
    isCreating,
    importError,
    importJob,
    clearImportError: () => setImportError(null),
    create2D,
    create3D,
    importFloorPlan,
  }
}
