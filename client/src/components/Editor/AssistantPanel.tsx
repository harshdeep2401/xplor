import { useEffect, useRef, useState } from 'react'
import { Check, Eye, MessageSquare, Send, X } from 'lucide-react'
import Button from '../ui/Button'
import { inputClass } from '../ui/Field'
import { MAX_MESSAGE_LENGTH } from '../../services/assistant'
import type { AnswerStatus, AssistantState } from '../../pages/home/useAssistant'

const STATUS_NOTES: Partial<Record<AnswerStatus, string>> = {
  applied: 'Applied.',
  discarded: 'Discarded.',
}

// The AI editor's chat (P8.3), at the top of the right sidebar in both views.
// Each change it proposes is shown in the open view first; nothing changes
// until Apply (one undo step). Discard, or a new request, drops it.
export default function AssistantPanel({
  assistant,
  onSend,
  onApply,
}: {
  assistant: Pick<
    AssistantState,
    'messages' | 'busy' | 'pending' | 'previewShown' | 'discard' | 'showPreview'
  >
  // The view adds its selection and where to show suggestions.
  onSend: (message: string) => void
  // The view selects what the change added or moved.
  onApply: () => void
}) {
  const [draft, setDraft] = useState('')
  const log = useRef<HTMLOListElement>(null)
  const { messages, busy, pending, previewShown } = assistant

  // Keep the newest message in sight.
  useEffect(() => {
    const el = log.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, busy])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!draft.trim() || busy) return
    onSend(draft)
    setDraft('')
  }

  return (
    <section aria-labelledby="assistant-title" className="mb-6">
      <h3
        id="assistant-title"
        className="mb-2 flex items-center gap-2 text-lg font-semibold text-ink"
      >
        <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
        Assistant
      </h3>

      {messages.length === 0 ? (
        <p className="mb-2 rounded-xl bg-surface-2 p-3 text-xs text-muted">
          Ask for a change, like “add a sofa to the living room” or “turn the bed to face the
          window”. You see each change first; nothing changes until you press Apply.
        </p>
      ) : (
        <ol
          ref={log}
          aria-label="Conversation"
          className="mb-2 max-h-72 list-none space-y-2 overflow-y-auto pl-0"
        >
          {messages.map((m) => {
            const mine = m.from === 'you'
            const waiting = m.status === 'pending' && pending
            const note = m.note ?? (m.status ? STATUS_NOTES[m.status] : undefined)
            return (
              <li
                key={m.id}
                aria-label={mine ? 'You' : 'Assistant'}
                className={
                  mine
                    ? 'ml-6 rounded-lg bg-primary/15 p-2 text-sm text-ink'
                    : `mr-6 rounded-lg border border-solid p-2 text-sm ${
                        m.status === 'error'
                          ? 'border-danger/50 text-danger'
                          : waiting
                            ? 'border-primary/60 text-ink'
                            : 'border-line text-ink'
                      }`
                }
              >
                <p>{m.text}</p>
                {note && <p className="mt-1 text-xs text-muted">{note}</p>}
                {waiting && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={onApply}
                      icon={<Check className="h-4 w-4" aria-hidden="true" />}
                    >
                      Apply
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={assistant.discard}
                      icon={<X className="h-4 w-4" aria-hidden="true" />}
                    >
                      Discard
                    </Button>
                    {previewShown ? (
                      <span className="text-xs text-muted">Shown in the view.</span>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={assistant.showPreview}
                        icon={<Eye className="h-4 w-4" aria-hidden="true" />}
                      >
                        Show
                      </Button>
                    )}
                  </div>
                )}
              </li>
            )
          })}
          {busy && (
            <li role="status" className="mr-6 p-2 text-xs text-muted">
              Thinking…
            </li>
          )}
        </ol>
      )}

      <form onSubmit={submit} className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder="Ask the assistant…"
          aria-label="Message to the assistant"
          className={`${inputClass} min-w-0 flex-1 py-1.5`}
        />
        <Button
          type="submit"
          size="sm"
          variant="primary"
          loading={busy}
          disabled={!draft.trim()}
          aria-label="Send"
          title="Send"
          icon={<Send className="h-4 w-4" aria-hidden="true" />}
        />
      </form>
    </section>
  )
}
