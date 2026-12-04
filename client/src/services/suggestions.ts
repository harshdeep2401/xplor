import apiClient from './apiClient'
import type { HomeV1 } from '@xplor/home'
import { parseResponse, suggestionsResponse, type RoomSuggestions } from './apiSchemas'

export type { FurnitureSuggestion, RoomSuggestions, SuggestionGroup } from './apiSchemas'

// POST /api/projects/:id/suggestions: furniture for each room of `home` (its
// first level), as it is now: unsaved edits count.
export async function fetchSuggestions(
  projectId: string,
  home: HomeV1,
): Promise<RoomSuggestions[]> {
  const { data } = await apiClient.post<unknown>(`/projects/${projectId}/suggestions`, {
    home,
  })
  return parseResponse(suggestionsResponse, data, 'suggestions list').rooms
}

const TYPE_NAMES: Record<string, string> = {
  living: 'Living room',
  bedroom: 'Bedroom',
  kitchen: 'Kitchen',
  dining: 'Dining room',
  bathroom: 'Bathroom',
  office: 'Office',
  hallway: 'Hallway',
  other: 'Room',
}

// A room's kind in words ("Bedroom"), for a room without a name.
export const roomTypeName = (type: string): string => TYPE_NAMES[type] ?? 'Room'

// "Kitchen · 12 m²", or "Bedroom (room 2) · 12 m²" for an unnamed room.
export function roomLabel(
  room: Pick<RoomSuggestions, 'name' | 'type' | 'area'>,
  index: number,
): string {
  const area = `${Math.round(room.area * 10) / 10} m²`
  if (room.name) return `${room.name} · ${area}`
  return `${roomTypeName(room.type)} (room ${index + 1}) · ${area}`
}
