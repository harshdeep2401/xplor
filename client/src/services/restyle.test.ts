import { describe, expect, test } from 'vitest'
import { restyleMessage, type RestylePlan } from './restyle'

const plan = (over: Partial<RestylePlan> = {}): RestylePlan => ({
  command: null,
  swapped: [],
  kept: [],
  alreadyInStyle: 0,
  ...over,
})
const swap = (itemId: string) => ({ itemId, from: 'Old', to: 'New', role: 'bed' })

describe('restyleMessage', () => {
  test("says what was swapped and what was kept, and why (the user's wording)", () => {
    expect(
      restyleMessage(
        plan({
          swapped: [swap('a'), swap('b'), swap('c')],
          kept: [
            { itemId: 's', name: 'Sofa', role: 'sofa', reason: 'noRoom' },
            { itemId: 'b', name: 'Bed', role: 'bed', reason: 'noMatch' },
          ],
        }),
        'modern',
      ),
    ).toBe(
      'Restyled 3 pieces. 2 pieces kept: Sofa (no room for the modern one), Bed (no modern bed).',
    )
    expect(
      restyleMessage(
        plan({
          swapped: [swap('a')],
          kept: [{ itemId: 'p', name: 'Pillow', role: null, reason: 'noMatch' }],
        }),
        'scandinavian',
      ),
    ).toBe('Restyled 1 piece. 1 piece kept: Pillow (no Scandinavian match).')
  })

  test('lists five kept pieces and counts the rest', () => {
    const kept = Array.from({ length: 7 }, (_, i) => ({
      itemId: `k${i}`,
      name: `Chair ${i + 1}`,
      role: 'dining chair',
      reason: 'noMatch' as const,
    }))
    expect(restyleMessage(plan({ kept }), 'classic')).toBe(
      '7 pieces kept: Chair 1 (no classic dining chair), Chair 2 (no classic dining chair), ' +
        'Chair 3 (no classic dining chair), Chair 4 (no classic dining chair), ' +
        'Chair 5 (no classic dining chair), and 2 more.',
    )
  })

  test('nothing to do: already in the style, or no library furniture', () => {
    expect(restyleMessage(plan({ alreadyInStyle: 4 }), 'modern')).toBe(
      'Every piece is already modern.',
    )
    expect(restyleMessage(plan(), 'modern')).toBe(
      'There is no furniture from the library to restyle.',
    )
  })
})
