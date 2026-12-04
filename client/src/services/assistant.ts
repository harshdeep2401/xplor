import apiClient from './apiClient'
import type { HomeV1 } from '@xplor/home'
import { assistantAnswer, parseResponse, type AssistantAnswer } from './apiSchemas'

export type { AssistantAnswer } from './apiSchemas'

export interface AssistantRequest {
  // The home as the editor shows it now (unsaved edits count).
  home: HomeV1
  message: string
  // What is selected (document ids), so "this" means it.
  selectedItemId?: string
}

// POST /api/projects/:id/assistant (P8.2): what the user typed, answered as one
// checked change, a room to show suggestions for, or a refusal. Nothing is
// stored; the editor previews the change and applies it, or discards it.
export async function askAssistant(
  projectId: string,
  request: AssistantRequest,
): Promise<AssistantAnswer> {
  const { data } = await apiClient.post<unknown>(`/projects/${projectId}/assistant`, request)
  return parseResponse(assistantAnswer, data, 'assistant answer')
}

// The longest message the server takes (server/schemas/projects.ts).
export const MAX_MESSAGE_LENGTH = 500
