import type { Request, Response } from 'express'
import { env } from '../config/env'
import { ServiceUnavailableError } from '../errors'
import { assertOwnsProject, currentUserId } from '../services/access'
import {
  assistantModels,
  BothUnavailableError,
  LlmRateLimitedError,
  LlmUnavailableError,
} from '../services/assistant'
import { answerRequest } from '../services/assistant/answer'
import { listCatalog } from '../services/catalog'
import type { IdParams } from '../schemas/common'
import type { AssistantBody } from '../schemas/projects'

export const ASSISTANT_OFF = 'The assistant is switched off on this server.'
export const ASSISTANT_UNAVAILABLE =
  'The assistant is not available right now. Please try again in a few minutes; everything else works as usual.'

// POST /api/projects/:id/assistant  Body: { home, message, selectedItemId?, selectedRoomId? }
// The AI editor (P8.2): what the user typed becomes one checked change for the
// editor to preview and apply as one undo step (`change`), a room to open the
// suggestions for (`suggest`), or a refusal in words (`refuse`). The model only
// names an intent; the server places and checks (services/assistant). Nothing
// is stored. No model configured: 503 ASSISTANT_OFF. The main model unreachable,
// too slow or rate-limited: the fallback model when one is configured (P8.2b),
// else (or when it fails too) 503 ASSISTANT_UNAVAILABLE. Nothing is sent to a
// model the configuration doesn't name.
export const askAssistant = async (
  req: Request<IdParams, unknown, AssistantBody>,
  res: Response,
) => {
  await assertOwnsProject(req.params.id, currentUserId(req))
  const models = assistantModels()
  if (!models) throw new ServiceUnavailableError(ASSISTANT_OFF, 'ASSISTANT_OFF')

  const catalog = await listCatalog()
  try {
    const { answer, facts } = await answerRequest(models, catalog, req.body, env.LLM_TIMEOUT_MS)
    const { mainFailure, ...rest } = facts
    if (mainFailure) {
      req.log.warn(
        failureFacts(models.main.name, mainFailure),
        'Assistant main model not available',
      )
    }
    // What happened, never what the user typed.
    req.log.info(
      {
        ...rest,
        fallback: Boolean(mainFailure),
        kind: answer.kind,
        reason: answer.kind === 'refuse' ? answer.reason : undefined,
      },
      'Assistant answered',
    )
    res.status(200).json(answer)
  } catch (error) {
    if (!(error instanceof LlmUnavailableError)) throw error
    if (error instanceof BothUnavailableError && models.fallback) {
      req.log.warn(failureFacts(models.main.name, error.main), 'Assistant main model not available')
      req.log.warn(
        failureFacts(models.fallback.name, error.fallback),
        'Assistant model not available',
      )
    } else {
      req.log.warn(failureFacts(models.main.name, error), 'Assistant model not available')
    }
    throw new ServiceUnavailableError(ASSISTANT_UNAVAILABLE, 'ASSISTANT_UNAVAILABLE')
  }
}

// A model's failure for the log: its status and the start of its message.
function failureFacts(provider: string, error: LlmUnavailableError) {
  return {
    provider,
    status: error.status,
    rateLimited: error instanceof LlmRateLimitedError,
    err: error.message.slice(0, 200),
  }
}
