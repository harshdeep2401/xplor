import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { applyHomeCommand, type HomeCommand } from '@xplor/home'
import { askAssistant } from '../../services/assistant'
import { getApiErrorMessage } from '../../services/errors'
import type { HomeEditor } from './useHomeDocument'

// What came of an assistant answer:
//   pending    a change shown as a preview, waiting for Apply / Discard
//   applied    applied (one undo step)
//   discarded  discarded, or replaced by a newer request
//   failed     the change could not be applied (`note` says why)
//   info       anything else: suggestions opened, a refusal
//   error      no answer (not available, quota, network)
export type AnswerStatus = 'pending' | 'applied' | 'discarded' | 'failed' | 'info' | 'error'

export interface AssistantMessage {
  id: number
  from: 'you' | 'assistant'
  text: string
  status?: AnswerStatus
  note?: string
}

// What the open view adds to a request: its selection, and where to show a
// room's suggestions.
export interface SendContext {
  selectedItemId?: string
  onSuggest?: (roomId: string) => void
}

// The conversation is kept for the visit, not stored; long ones drop the oldest.
const MAX_MESSAGES = 40

export const ANSWER_FAILED = 'The assistant could not answer. Please try again.'

// The AI editor (P8.3), the same in both views: what the user types goes to
// the server, which answers with one checked change (P8.2). The change is
// shown as a preview in the open view (editor.preview, never an undo step)
// until Apply (one undo step, autosaved like any edit) or Discard. Held by the
// editor page, so the conversation and a pending change survive the 2D / 3D
// switch. One request at a time; a new one discards the pending change.
export function useAssistant({
  projectId,
  editor,
}: {
  projectId: string
  editor: Pick<HomeEditor, 'doc' | 'dispatch' | 'preview' | 'previewCommand'>
}) {
  const [messages, setMessages] = useState<AssistantMessage[]>([])
  const [pending, setPending] = useState<{
    messageId: number
    command: HomeCommand
    select?: string
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const nextId = useRef(1)
  const docRef = useRef(editor.doc)
  const pendingRef = useRef(pending)
  const previewCommandRef = useRef(editor.previewCommand)
  useLayoutEffect(() => {
    docRef.current = editor.doc
    pendingRef.current = pending
    previewCommandRef.current = editor.previewCommand
  })
  const { dispatch, preview } = editor

  const push = useCallback((message: Omit<AssistantMessage, 'id'>) => {
    const id = nextId.current++
    setMessages((list) => [...list, { ...message, id }].slice(-MAX_MESSAGES))
    return id
  }, [])
  const update = useCallback((id: number, patch: Partial<AssistantMessage>) => {
    setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m)))
  }, [])

  // End the pending change: its preview goes (unless something else is shown
  // now, a gesture in progress) and its message says what came of it.
  const settle = useCallback(
    (status: AnswerStatus, note?: string) => {
      const current = pendingRef.current
      if (!current) return
      if (previewCommandRef.current === current.command) preview(null)
      pendingRef.current = null
      setPending(null)
      update(current.messageId, { status, note })
    },
    [preview, update],
  )

  const send = useCallback(
    async (text: string, context: SendContext = {}) => {
      const message = text.trim()
      if (!message || busy) return
      settle('discarded')
      push({ from: 'you', text: message })
      setBusy(true)
      try {
        const answer = await askAssistant(projectId, {
          home: docRef.current,
          message,
          ...(context.selectedItemId ? { selectedItemId: context.selectedItemId } : {}),
        })
        if (answer.kind === 'change') {
          // An edit made while the answer was on its way may leave it no
          // longer fitting: say so rather than show a preview that can't apply.
          const check = applyHomeCommand(docRef.current, answer.command)
          if (!check.ok) {
            push({
              from: 'assistant',
              text: answer.reply,
              status: 'failed',
              note: `It no longer fits the plan: ${check.reason}`,
            })
            return
          }
          const id = push({ from: 'assistant', text: answer.reply, status: 'pending' })
          const next = { messageId: id, command: answer.command, select: answer.select }
          pendingRef.current = next
          setPending(next)
          preview(answer.command)
        } else {
          if (answer.kind === 'suggest') context.onSuggest?.(answer.roomId)
          push({ from: 'assistant', text: answer.reply, status: 'info' })
        }
      } catch (e) {
        push({ from: 'assistant', text: getApiErrorMessage(e, ANSWER_FAILED), status: 'error' })
      } finally {
        setBusy(false)
      }
    },
    [projectId, busy, settle, push, preview],
  )

  // Apply the pending change as one undo step (the rules check it again), then
  // select what it added or changed.
  const apply = useCallback(
    (select?: (id: string) => void) => {
      const current = pendingRef.current
      if (!current) return
      const result = dispatch(current.command)
      pendingRef.current = null
      setPending(null)
      if (result.ok) {
        update(current.messageId, { status: 'applied' })
        if (current.select && select) select(current.select)
      } else {
        update(current.messageId, {
          status: 'failed',
          note: `It no longer fits the plan: ${result.reason}`,
        })
      }
    },
    [dispatch, update],
  )

  const discard = useCallback(() => settle('discarded'), [settle])

  // Show the pending change again (another edit or gesture ended its preview).
  const showPreview = useCallback(() => {
    const current = pendingRef.current
    if (!current) return
    const result = preview(current.command)
    if (result && !result.ok) {
      preview(null)
      settle('failed', `It no longer fits the plan: ${result.reason}`)
    }
  }, [preview, settle])

  return {
    messages,
    busy,
    // A change waiting for Apply / Discard, and whether its preview is the one shown.
    pending: pending !== null,
    previewShown: pending !== null && editor.previewCommand === pending.command,
    send,
    apply,
    discard,
    showPreview,
  }
}

export type AssistantState = ReturnType<typeof useAssistant>
