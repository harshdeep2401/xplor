// Checks a whole home document beyond its JSON Schema: what the schema can't
// say. Used where a document arrives whole (a save), not command by command.
// Conflicts (furniture in walls...) are not integrity errors: stored homes may
// have them (migrated projects do) and they never block.
import type { HomeV1 } from './types'

export function homeIntegrityProblem(home: HomeV1): string | null {
  const seen = new Set<string>()
  for (const level of home.levels) {
    for (const list of [
      [level],
      level.walls,
      level.openings,
      level.labels,
      level.items,
      level.lights,
    ]) {
      for (const { id } of list) {
        if (seen.has(id)) return `The id ${id} is used twice.`
        seen.add(id)
      }
    }
    const walls = new Set(level.walls.map((w) => w.id))
    const orphan = level.openings.find((o) => !walls.has(o.wallId))
    if (orphan) return `Opening ${orphan.id} is on wall ${orphan.wallId}, which isn't on its level.`
  }
  return null
}
