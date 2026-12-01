// The list of models the asset pipeline builds (P5.2): scripts/catalog-sources.json.
// Each item names where its model comes from and the catalog facts a person
// decides (name, room types, tags, style); the pipeline measures the rest
// (dimensions, file, thumbnail). Poly Haven and Sketchfab models get their
// credit from the source's API; a model from a file must state its credit here.
import fs from 'fs'
import path from 'path'
import { z } from 'zod'
import { STYLES, creditSchema } from '../../services/catalog'
import { catalogItemSchema } from '../../services/catalogSeed'

export const SOURCES_FILE = path.join(__dirname, '..', 'catalog-sources.json')

const fromSchema = z.union([
  // A Poly Haven model id (https://polyhaven.com/a/<id>), CC0.
  z.object({ polyhaven: z.string().regex(/^[A-Za-z0-9_-]+$/) }).strict(),
  // A Sketchfab model uid (the 32 hex characters at the end of its page's
  // address), CC0 or CC-BY: downloaded once, then kept (pipeline/sketchfab.ts).
  z.object({ sketchfab: z.string().regex(/^[0-9a-f]{32}$/) }).strict(),
  // A .glb / .gltf on disk, relative to the sources file (for models
  // downloaded by hand, e.g. CC-BY ones). Needs `credit` on the item.
  z.object({ file: z.string().min(1) }).strict(),
])

// Hand fixes for a model the pipeline can't infer.
const fixSchema = z
  .object({
    // Multiply every side (a model authored in centimetres: 0.01).
    scale: z.number().positive().optional(),
    // Turn around the vertical axis, degrees, so the front faces +z.
    rotateY: z.number().optional(),
    // Or scale uniformly until the height / the width (x, after the turn) is
    // this many metres: for a model of unknown units. One of the two.
    height: z.number().positive().max(6).optional(),
    width: z.number().positive().max(6).optional(),
  })
  .strict()
  .refine((f) => f.height === undefined || f.width === undefined, {
    message: 'give height or width, not both',
  })

export const sourceItemSchema = z
  .object({
    slug: catalogItemSchema.shape.slug,
    name: catalogItemSchema.shape.name,
    category: catalogItemSchema.shape.category,
    roomTypes: catalogItemSchema.shape.roomTypes,
    tags: z.array(z.string()).min(1),
    placement: catalogItemSchema.shape.placement,
    styles: z.array(z.enum(STYLES)).min(1),
    from: fromSchema,
    credit: creditSchema.optional(),
    // A large piece (sofa, bed, a leafy plant) gets the larger triangle budget.
    hero: z.boolean().optional(),
    fix: fixSchema.optional(),
    // Texture side per kind for this item, over the defaults (TEXTURE_SIZE).
    textureSize: z
      .object({
        color: z.number().int().min(64).max(1024).optional(),
        normal: z.number().int().min(64).max(1024).optional(),
        data: z.number().int().min(64).max(1024).optional(),
      })
      .strict()
      .optional(),
    // Someone looked: the source's stated size doesn't describe this model
    // (another pose, say), so don't compare with it.
    ignoreStatedSize: z.literal(true).optional(),
  })
  .strict()
export type SourceItem = z.infer<typeof sourceItemSchema>

export const sourcesSchema = z
  .object({
    // Asset ids are "<source>-<slug>" (as in furniture-catalog.json).
    source: z.string().regex(/^[a-z0-9-]+$/),
    items: z.array(sourceItemSchema).min(1),
  })
  .strict()
export type Sources = z.infer<typeof sourcesSchema>

// Problems the schema can't express: duplicate slugs, a file model without a
// credit.
export function sourcesProblems(sources: Sources): string[] {
  const problems: string[] = []
  const seen = new Set<string>()
  for (const item of sources.items) {
    if (seen.has(item.slug)) problems.push(`"${item.slug}": duplicate slug`)
    seen.add(item.slug)
    if ('file' in item.from && !item.credit) {
      problems.push(`"${item.slug}": a model from a file needs a credit (author, licence, url)`)
    }
  }
  return problems
}

export function parseSources(raw: unknown, name = 'catalog-sources.json'): Sources {
  const parsed = sourcesSchema.safeParse(raw)
  if (!parsed.success) throw new Error(`${name} is invalid:\n${z.prettifyError(parsed.error)}`)
  const problems = sourcesProblems(parsed.data)
  if (problems.length) throw new Error(`${name} has problems:\n  ${problems.join('\n  ')}`)
  return parsed.data
}

export function readSources(file = SOURCES_FILE): Sources {
  return parseSources(JSON.parse(fs.readFileSync(file, 'utf8')), path.basename(file))
}
