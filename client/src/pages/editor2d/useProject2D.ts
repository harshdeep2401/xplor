import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import apiClient from '../../services/apiClient'
import { getApiErrorMessage } from '../../services/errors'
import { toast } from '../../components/toast/toast'
import type { EditorElement } from '../../editor/canvas/elements'
import {
  toCanvasV2,
  fromCanvasV2,
  isCanvasV2,
  DEFAULT_PIXELS_PER_METRE,
  DEFAULT_WALL_HEIGHT_M,
} from '../../editor/canvas/canvasV2'
import type { PlanDoc } from '../../editor/commands/plan/commands'
import type { PlanEditor } from './usePlanDocument'
import type { Editor2DProject } from './types'

// Autosave waits this long after the last edit.
const AUTOSAVE_DELAY_MS = 1500

// The project behind the 2D editor: loading its drawing (elements, scale, wall
// height) into the editor, autosave (as the canvas-v2 contract), and converting
// to 3D. The drawing itself lives in the editor (usePlanDocument).
export function useProject2D(
  projectId: string | undefined,
  { doc, reset, loaded }: Pick<PlanEditor, 'doc' | 'reset' | 'loaded'>,
) {
  const navigate = useNavigate()
  const [project, setProject] = useState<Editor2DProject | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveStatus, setSaveStatus] = useState('Saved')
  // True after an autosave failed, so the next successful save can say so.
  const saveFailedRef = useRef(false)

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await apiClient.get<{ project: Editor2DProject }>(`/projects/${projectId}`)
        setProject(data.project)

        // The stored canvas is either the canvas-v2 contract or the legacy
        // { elements: [] } shape (older projects). Resolve both.
        const raw = data.project.canvas
        // The scale (px per metre) and wall height ride along in canvas-v2, so
        // the 2D→3D converter uses real values instead of guessed defaults.
        if (isCanvasV2(raw)) {
          reset(fromCanvasV2(raw))
        } else {
          // A legacy canvas carries no scale/height: fall back to the project's
          // canonical columns (or the built-in defaults).
          reset({
            elements: (raw as { elements?: EditorElement[] } | null)?.elements || [],
            pixelsPerMetre: data.project.scalePixelsPerMeter ?? DEFAULT_PIXELS_PER_METRE,
            wallHeight: data.project.defaultWallHeightM ?? DEFAULT_WALL_HEIGHT_M,
          })
        }
      } catch (error) {
        const message = getApiErrorMessage(error, 'Could not open this project.')
        setLoadError(message)
        toast.error(message)
      }
    }
    void load()
  }, [projectId, reset])

  // Save the drawing as canvas-v2 (walls, parametric openings, real scale and
  // wall height). Returns whether it worked. A failure shows one toast that
  // stays until a later save succeeds (autosave retries on the next edit).
  const saveProject = useCallback(
    async (toSave: PlanDoc): Promise<boolean> => {
      setSaveStatus('Saving...')
      try {
        await apiClient.put(`/projects/${projectId}`, {
          canvas: toCanvasV2(toSave.elements, toSave.pixelsPerMetre, toSave.wallHeight),
        })
        setSaveStatus('Saved')
        if (saveFailedRef.current) {
          saveFailedRef.current = false
          toast.success('Saved. Your changes are safe again.', { id: 'autosave' })
        }
        return true
      } catch (error) {
        setSaveStatus('Error saving')
        saveFailedRef.current = true
        toast.error(
          `${getApiErrorMessage(error, 'Your changes could not be saved.')} Keep this tab open; saving is retried on your next edit.`,
          { id: 'autosave', duration: 0 },
        )
        return false
      }
    },
    [projectId],
  )

  // Autosave after edits (scale and wall height are part of the drawing too).
  useEffect(() => {
    if (!project || !loaded) return // nothing to save before the first load
    const timer = setTimeout(() => {
      void saveProject(doc)
    }, AUTOSAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [doc, saveProject, project, loaded])

  // Convert the current 2D plan → canonical 3D scene, then open the 3D editor.
  // Save first, so the backend converts the latest drawing, not a stale one.
  const convertTo3D = useCallback(async () => {
    if (!(await saveProject(doc))) return
    setSaveStatus('Converting…')
    try {
      await apiClient.post(`/projects/${projectId}/convert`)
      navigate(`/editor/3d/${projectId}`)
    } catch (error) {
      setSaveStatus('Convert failed')
      toast.error(getApiErrorMessage(error, 'Could not convert the plan to 3D. Please try again.'))
    }
  }, [projectId, doc, saveProject, navigate])

  return {
    project,
    loadError,
    saveStatus,
    convertTo3D,
  }
}
