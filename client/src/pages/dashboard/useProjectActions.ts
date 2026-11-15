import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import apiClient from '../../services/apiClient'
import { getApiErrorMessage } from '../../services/errors'
import { toast } from '../../components/toast/toast'
import type { FloorPlanUploadResponse, Project } from '../../types/api'
import { importResultFromJob } from './importResult'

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

  const create2D = async ({ name, canvasWidth, canvasHeight }: Create2DInput) => {
    setIsCreating(true)
    try {
      const { data } = await apiClient.post<{ project: Project }>('/projects', {
        name,
        canvasWidth: Number(canvasWidth),
        canvasHeight: Number(canvasHeight),
        type: '2d',
      })
      navigate(`/editor/2d/${data.project.id}`)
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
      navigate(`/editor/3d/${data.project.id}`, {
        state: {
          gridWidth: Number(gridWidth),
          gridLength: Number(gridLength),
          height: Number(height),
        },
      })
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Could not create the project. Please try again.'))
    } finally {
      setIsCreating(false)
    }
  }

  // Path B: create a 2D project, upload the plan image, and open the editor. The
  // server runs detection synchronously, so the response already carries the
  // finished job. A failed detection still opens the editor: the image is
  // stored, so the user can trace it by hand.
  const importFloorPlan = async (name: string, file: File | null) => {
    if (!file) {
      setImportError('Choose a floor-plan image first.')
      return
    }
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
      form.append('floorPlan', file)
      const { data } = await apiClient.post<FloorPlanUploadResponse>(
        `/projects/${projectId}/upload-floor-plan`,
        form,
      )
      navigate(`/editor/2d/${projectId}`, {
        state: { importResult: importResultFromJob(data.job) },
      })
    } catch (error) {
      // The upload itself was rejected (bad file type, too large…): don't leave
      // an empty project behind.
      if (projectId) {
        await apiClient.delete(`/projects/${projectId}`).catch(() => {})
      }
      setImportError(getApiErrorMessage(error, 'Upload failed. Please try again.'))
    } finally {
      setIsCreating(false)
    }
  }

  return {
    isCreating,
    importError,
    clearImportError: () => setImportError(null),
    create2D,
    create3D,
    importFloorPlan,
  }
}
