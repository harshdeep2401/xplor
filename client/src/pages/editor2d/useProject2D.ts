import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { HomeV1 } from '@xplor/home'
import apiClient from '../../services/apiClient'
import { documentResponse, documentSavedResponse, parseResponse } from '../../services/apiSchemas'
import { getApiErrorCode, getApiErrorMessage } from '../../services/errors'
import { toast } from '../../components/toast/toast'
import type { HomeEditor } from '../home/useHomeDocument'
import type { Editor2DProject } from './types'

// Autosave waits this long after the last edit.
const AUTOSAVE_DELAY_MS = 1500

// The project behind the 2D editor: loading its home document into the editor
// (useHomeDocument), autosave (PUT /document with the version it was loaded
// at), and converting to 3D. A save that finds the project changed elsewhere
// (409) never overwrites it: the user is asked to reload.
export function useProject2D(
  projectId: string | undefined,
  { doc, reset, loaded }: Pick<HomeEditor, 'doc' | 'reset' | 'loaded'>,
) {
  const navigate = useNavigate()
  const [project, setProject] = useState<Editor2DProject | null>(null)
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
          apiClient.get<{ project: Editor2DProject }>(`/projects/${projectId}`),
          apiClient.get<unknown>(`/projects/${projectId}/document`),
        ])
        const loadedDoc = parseResponse(documentResponse, d, 'project document')
        versionRef.current = loadedDoc.version
        savedRef.current = loadedDoc.document
        setProject(p.project)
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

  // Save, then open the 3D editor (the old one converts the saved plan).
  const convertTo3D = useCallback(async () => {
    if (!(await saveDocument(doc))) return
    setSaveStatus('Converting…')
    try {
      await apiClient.post(`/projects/${projectId}/convert`)
      navigate(`/editor/3d/${projectId}`)
    } catch (error) {
      setSaveStatus('Convert failed')
      toast.error(getApiErrorMessage(error, 'Could not convert the plan to 3D. Please try again.'))
    }
  }, [projectId, doc, saveDocument, navigate])

  return { project, loadError, saveStatus, convertTo3D }
}
