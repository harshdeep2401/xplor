import { prisma } from '../config/db'
import { logger } from '../config/logger'
import { reportError } from './errorTracking'
import { deletePrefix } from './storage'

// Remove a user and everything of theirs: the database rows (projects, scenes,
// jobs... cascade from the user) and their stored files (floor plans, GLB
// exports, imported models and textures). Files go after the rows so a
// failure leaves orphaned files, never an account whose files are gone; the
// failure is logged with the prefixes to clean up.
export async function deleteAccount(userId: string): Promise<void> {
  const projects = await prisma.project.findMany({ where: { userId }, select: { id: true } })
  const prefixes = [
    `floor-plans/${userId}/`,
    ...projects.flatMap((p) => [`glb/${p.id}/`, `project-files/${p.id}/`]),
  ]

  await prisma.user.delete({ where: { id: userId } })

  const results = await Promise.allSettled(prefixes.map((prefix) => deletePrefix(prefix)))
  results.forEach((result, i) => {
    if (result.status === 'rejected') {
      logger.error({ err: result.reason, prefix: prefixes[i] }, 'Could not delete stored files')
      reportError(result.reason, { tags: { area: 'storage' }, extra: { prefix: prefixes[i] } })
    }
  })
}
