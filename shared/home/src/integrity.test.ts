import { expect, test } from 'vitest'
import { homeIntegrityProblem } from './integrity'
import { home, room4x3, sofa } from './fixtures/home'

test('a sound home has no problem, even with conflicts in it', () => {
  // A sofa inside a wall is a conflict, not an integrity error.
  expect(homeIntegrityProblem(home({ walls: room4x3(), items: [sofa('s', 0, 0)] }))).toBeNull()
})

test('ids are unique across the whole home, levels included', () => {
  expect(homeIntegrityProblem(home({ walls: room4x3(), items: [sofa('w1', 1, 1)] }))).toBe(
    'The id w1 is used twice.',
  )
  expect(homeIntegrityProblem(home({ items: [sofa('level-1', 1, 1)] }))).toBe(
    'The id level-1 is used twice.',
  )
})

test('an opening must be on a wall of its own level', () => {
  const doc = home({
    walls: room4x3(),
    openings: [{ id: 'd', type: 'door', wallId: 'gone', offset: 0.5, width: 1, height: 2 }],
  })
  expect(homeIntegrityProblem(doc)).toBe("Opening d is on wall gone, which isn't on its level.")
})
