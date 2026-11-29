import { useCallback, useEffect, useRef, useState } from 'react'
import type { HomeV1 } from '@xplor/home'
import apiClient from '../../services/apiClient'
import { documentResponse, documentSavedResponse, parseResponse } from '../../services/apiSchemas'
import { getApiErrorCode, getApiErrorMessage } from '../../services/errors'
import { toast } from '../../components/toast/toast'
import type { HomeEditor } from './useHomeDocument'

// Autosave waits this long after the last edit.
const AUTOSAVE_DELAY_MS = 1500

export type View = '2d' | '3d'

// What the editors need to know about the project besides its document.
export interface ProjectInfo {
  name: string
  type?: '2d' | '3d'
  // The 2D board in board pixels (its scale is the document's trace).
  canvasWidth: number
  canvasHeight: number
  // The project's legacy scale, used when a document has no trace.
  scalePixelsPerMeter?: number
  // Uploaded floor-plan image (Path B), drawn 1:1 on the board under the plan.
  floorPlanUrl?: string | null
}

// The project behind the editor page (both views): loading its home document
// into the editor (useHomeDocument), autosave (PUT /document with the version
// it was loaded at), and the view it opens in (`lastView`, saved when the user
// switches). A save that finds the project changed elsewhere (409) never
// overwrites it: the user is asked to reload.
export function useProjectHome(
  projectId: string | undefined,
  { doc, reset, loaded }: Pick<HomeEditor, 'doc' | 'reset' | 'loaded'>,
) {
  const [project, setProject] = useState<ProjectInfo | null>(null)
  const [view, setViewState] = useState<View>('2d')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveStatus, setSaveStatus] = useState('Saved')
  // The version the next save is made against.
  const versionRef = useRef(0)
  // The document as last saved (or loaded): nothing to save while it's this one.
  const savedRef = useRef<HomeV1 | null>(null)
  // True after an autosave failed, so the next successful save can say so.
  const saveFailedRef = useRef(false)
  // Set after a 409: saving stops until the page is reloaded.
  const staleRef = useRef(false)

  useEffect(() => {
    const load = async () => {
      try {
        const [{ data: p }, { data: d }] = await Promise.all([
          apiClient.get<{ project: ProjectInfo }>(`/projects/${projectId}`),
          apiClient.get<unknown>(`/projects/${projectId}/document`),
        ])
        const loadedDoc = parseResponse(documentResponse, d, 'project document')
        versionRef.current = loadedDoc.version
        savedRef.current = loadedDoc.document
        setProject(p.project)
        setViewState(loadedDoc.lastView)
        reset(loadedDoc.document)
      } catch (error) {
        const message = getApiErrorMessage(error, 'Could not open this project.')
        setLoadError(message)
        toast.error(message)
      }
    }
    void load()
  }, [projectId, reset])

  // Returns whether the document is saved. A failure shows one toast that stays
  // until a later save succeeds (autosave retries on the next edit).
  const saveDocument = useCallback(
    async (toSave: HomeV1): Promise<boolean> => {
      if (staleRef.current) return false
      if (toSave === savedRef.current) return true
      setSaveStatus('Saving...')
      try {
        const { data } = await apiClient.put<unknown>(`/projects/${projectId}/document`, {
          document: toSave,
          version: versionRef.current,
        })
        versionRef.current = parseResponse(documentSavedResponse, data, 'save result').version
        savedRef.current = toSave
        setSaveStatus('Saved')
        if (saveFailedRef.current) {
          saveFailedRef.current = false
          toast.success('Saved. Your changes are safe again.', { id: 'autosave' })
        }
        return true
      } catch (error) {
        if (getApiErrorCode(error) === 'DOCUMENT_CONFLICT') {
          staleRef.current = true
          setSaveStatus('Not saved')
          toast.error(
            'This project was changed in another tab or window. Reload the page to see the latest version; edits made here since then are not saved.',
            { id: 'autosave', duration: 0 },
          )
          return false
        }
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

  // Autosave after edits.
  useEffect(() => {
    if (!project || !loaded) return // nothing to save before the first load
    if (doc === savedRef.current) return
    const timer = setTimeout(() => {
      void saveDocument(doc)
    }, AUTOSAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [doc, saveDocument, project, loaded])

  // Save now (the Save button), without waiting for autosave.
  const saveNow = useCallback(() => saveDocument(doc), [saveDocument, doc])

  // Switch views; the project opens in this one next time. Remembering it is
  // best effort: failing to do so never blocks the switch.
  const setView = useCallback(
    (next: View) => {
      setViewState(next)
      apiClient.put(`/projects/${projectId}/view`, { view: next }).catch(() => {})
    },
    [projectId],
  )

  return { project, view, setView, loadError, saveStatus, saveNow }
}

export type ProjectHome = ReturnType<typeof useProjectHome>
