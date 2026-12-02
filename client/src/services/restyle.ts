import apiClient from './apiClient'
import type { HomeV1, Style } from '@xplor/home'
import { parseResponse, restyleResponse, type RestylePlan } from './apiSchemas'

export type { RestylePlan } from './apiSchemas'

// POST /api/projects/:id/restyle (P5.5): the plan for swapping the furniture of
// `home` (one room, or the whole home when roomId is null) for pieces of
// `style`. The home is sent as it is now: unsaved edits count. Nothing is
// stored: the editor applies the plan's command.
export async function fetchRestyle(
  projectId: string,
  home: HomeV1,
  style: Style,
  where: { roomId: string; levelId: string } | null,
): Promise<RestylePlan> {
  const { data } = await apiClient.post<unknown>(`/projects/${projectId}/restyle`, {
    home,
    style,
    ...(where ?? {}),
  })
  return parseResponse(restyleResponse, data, 'restyle plan')
}

// The style in a sentence ("no modern bed", "no Scandinavian bed").
const styleWord = (style: Style) => (style === 'scandinavian' ? 'Scandinavian' : style)
const pieces = (n: number) => `${n} ${n === 1 ? 'piece' : 'pieces'}`
// Names listed after a restyle; the rest are counted.
const LISTED = 5

// What a restyle did, for the person (the user's answer 16): "Restyled 3
// pieces. 2 pieces kept: Sofa (no room for the modern one), Bed (no modern bed)."
export function restyleMessage(plan: RestylePlan, style: Style): string {
  const word = styleWord(style)
  const parts: string[] = []
  if (plan.swapped.length) parts.push(`Restyled ${pieces(plan.swapped.length)}.`)
  if (plan.kept.length) {
    const why = (k: RestylePlan['kept'][number]) =>
      k.reason === 'noRoom'
        ? `no room for the ${word} one`
        : k.role
          ? `no ${word} ${k.role}`
          : `no ${word} match`
    const listed = plan.kept.slice(0, LISTED).map((k) => `${k.name} (${why(k)})`)
    const more = plan.kept.length - listed.length
    parts.push(
      `${pieces(plan.kept.length)} kept: ${listed.join(', ')}${more ? `, and ${more} more` : ''}.`,
    )
  }
  if (!plan.swapped.length && !plan.kept.length) {
    parts.push(
      plan.alreadyInStyle
        ? `Every piece is already ${word}.`
        : 'There is no furniture from the library to restyle.',
    )
  }
  return parts.join(' ')
}
