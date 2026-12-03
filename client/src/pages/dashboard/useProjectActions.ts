import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { emptyHome, withDefaultStyle } from '@xplor/home'
import apiClient from '../../services/apiClient'
import { getApiErrorMessage } from '../../services/errors'
import { toast } from '../../components/toast/toast'
import type { FloorPlanUploadResponse, ImportResult, JobSummary, Project } from '../../types/api'
import {
  dxfImportedResponse,
  dxfSummaryResponse,
  parseResponse,
  type DxfSummary,
} from '../../services/apiSchemas'
import { isCadFile, type DxfMapping } from './dxfLayers'
import { importResultFromJob } from './importResult'
import { PollTimeoutError, pollJob } from './pollJob'

export interface Create2DInput {
  name: string
  canvasWidth: number
  canvasHeight: number
}

// A CAD import between its two steps: the project made for it, the file, and
// what the file holds (for the layer choice).
export interface CadImport {
  projectId: string
  file: File
  summary: DxfSummary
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
  // A CAD plan waiting for the user's layer choice (null otherwise).
  const [cad, setCad] = useState<CadImport | null>(null)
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
      // height, in the default style (P5.6). Best effort: without it the
      // project opens at its canvas size (still in the default style).
      const document = withDefaultStyle(
        emptyHome({
          wallHeight: Number(height),
          area: { width: Number(gridWidth), length: Number(gridLength) },
        }),
      )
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
    if (isCadFile(file)) {
      await previewCad(name, file)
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

  // A CAD plan (DXF), step 1: make the project and ask the server what the file
  // holds, so the user can say which layers are walls, doors... (step 2).
  const previewCad = async (name: string, file: File) => {
    setIsCreating(true)
    setImportError(null)
    let projectId: string | null = null
    try {
      const { data: created } = await apiClient.post<{ project: Project }>('/projects', {
        name,
        type: '2d',
      })
      projectId = created.project.id
      const form = new FormData()
      form.append('file', file)
      const { data } = await apiClient.post(`/projects/${projectId}/import-dxf`, form)
      setCad({
        projectId,
        file,
        summary: parseResponse(dxfSummaryResponse, data, 'CAD layer list'),
      })
    } catch (error) {
      if (projectId) await apiClient.delete(`/projects/${projectId}`).catch(() => {})
      setImportError(getApiErrorMessage(error, 'Could not read the CAD file. Please try again.'))
    } finally {
      setIsCreating(false)
    }
  }

  // Step 2: import with the chosen layers and units, then open the editor.
  const importCad = async (mapping: DxfMapping) => {
    if (!cad) return
    setIsCreating(true)
    setImportError(null)
    try {
      const form = new FormData()
      form.append('file', cad.file)
      form.append('mapping', JSON.stringify(mapping))
      const { data } = await apiClient.post(`/projects/${cad.projectId}/import-dxf`, form)
      const imported = parseResponse(dxfImportedResponse, data, 'imported plan')
      const importResult: ImportResult = {
        status: 'cad',
        wallCount: imported.document.levels[0]?.walls.length ?? 0,
        notes: imported.notes,
      }
      setCad(null)
      navigate(`/editor/${cad.projectId}`, { state: { importResult } })
    } catch (error) {
      // The project stays empty: the user can change the choice and try again.
      setImportError(getApiErrorMessage(error, 'Import failed. Please try again.'))
    } finally {
      setIsCreating(false)
    }
  }

  // Leaving the layer choice: the project made for it goes again.
  const cancelCad = () => {
    if (cad) void apiClient.delete(`/projects/${cad.projectId}`).catch(() => {})
    setCad(null)
    setImportError(null)
  }

  return {
    isCreating,
    importError,
    importJob,
    cad,
    clearImportError: () => setImportError(null),
    create2D,
    create3D,
    importFloorPlan,
    importCad,
    cancelCad,
  }
}
