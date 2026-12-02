import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { Applied, HomeCommand, HomeV1, Style } from '@xplor/home'
import { toast } from '../../components/toast/toast'
import { getApiErrorMessage } from '../../services/errors'
import { fetchRestyle, restyleMessage } from '../../services/restyle'

interface RestyleDeps {
  projectId: string
  // The document as committed, and the level whose rooms are offered.
  doc: HomeV1
  levelId: string
  dispatch: (command: HomeCommand) => Applied<HomeV1>
}

// Restyle (P5.5), the same in both views: ask the server for the plan (it holds
// the catalog and the furniture roles), apply its one command (one undo step,
// autosaved like any edit) and keep the report to show ("Restyled 3 pieces.
// 1 piece kept: …"). roomId null = the whole project, which also sets its style.
export function useRestyle({ projectId, doc, levelId, dispatch }: RestyleDeps) {
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<string | null>(null)
  const docRef = useRef(doc)
  useLayoutEffect(() => {
    docRef.current = doc
  })

  const restyle = useCallback(
    async (style: Style, roomId: string | null) => {
      setBusy(true)
      setReport(null)
      try {
        const where = roomId ? { roomId, levelId } : null
        const plan = await fetchRestyle(projectId, docRef.current, style, where)
        if (plan.command) {
          // The rules check it again here: an edit made while the plan was on
          // its way may leave it no longer fitting.
          const result = dispatch(plan.command)
          if (!result.ok) {
            toast.error(result.reason, { id: 'edit-rejected' })
            return
          }
        }
        setReport(restyleMessage(plan, style))
      } catch (e) {
        toast.error(getApiErrorMessage(e, 'Could not restyle. Please try again.'))
      } finally {
        setBusy(false)
      }
    },
    [projectId, levelId, dispatch],
  )

  return { restyle, busy, report }
}

export type RestyleState = ReturnType<typeof useRestyle>
