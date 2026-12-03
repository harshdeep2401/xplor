// Publish the built realistic catalog (catalog-work/out, `npm run catalog:build`)
// to the public R2 bucket and write scripts/furniture-catalog-xplor.json, the
// committed catalog file that `npm run seed:assets` seeds.
//
//   npm run catalog:publish            upload new files, check them, write the file
//   npm run catalog:publish -- --dry   only say what would be uploaded
//
// Reads from server/.env: R2_ENDPOINT_URL, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
// (a token that may write the catalog bucket), CATALOG_R2_BUCKET (the PUBLIC
// catalog bucket, never the private uploads bucket in R2_BUCKET_NAME) and
// CATALOG_PUBLIC_URL (the bucket's public address, e.g. https://pub-….r2.dev or
// a custom domain). Files already in the bucket are not sent again, and nothing
// is ever deleted (saved projects keep their links). No database.
import fs from 'fs'
import path from 'path'
import dotenv from 'dotenv'
import prettier from 'prettier'
import { ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { REMOTE_CATALOG_FILE, catalogProblems, readCatalog } from '../services/catalogSeed'
import {
  CACHE_CONTROL,
  CATALOG_PREFIX,
  CONTENT_TYPES,
  catalogBaseUrl,
  hashedName,
  objectKey,
  remoteCatalog,
  type PublishedNames,
} from './pipeline/publish'

const SERVER_ROOT = path.join(__dirname, '..')
const OUT = path.join(SERVER_ROOT, 'catalog-work', 'out')
dotenv.config({ path: path.join(SERVER_ROOT, '.env'), quiet: true })

function need(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not set (server/.env)`)
  return value
}

interface Upload {
  key: string
  file: string
  size: number
  url: string
}

async function existingKeys(s3: S3Client, bucket: string): Promise<Set<string>> {
  const keys = new Set<string>()
  let token: string | undefined
  do {
    const page = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: `${CATALOG_PREFIX}/`,
        ContinuationToken: token,
      }),
    )
    for (const o of page.Contents ?? []) if (o.Key) keys.add(o.Key)
    token = page.IsTruncated ? page.NextContinuationToken : undefined
  } while (token)
  return keys
}

// Run fn over items, `limit` at a time.
async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0
  const worker = async () => {
    while (next < items.length) await fn(items[next++])
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}

async function main() {
  const dry = process.argv.includes('--dry')
  const built = readCatalog(path.join(OUT, 'catalog.json'))
  const bucket = need('CATALOG_R2_BUCKET')
  const baseUrl = catalogBaseUrl(need('CATALOG_PUBLIC_URL'))
  const s3 = new S3Client({
    region: 'auto',
    endpoint: need('R2_ENDPOINT_URL'),
    credentials: {
      accessKeyId: need('R2_ACCESS_KEY_ID'),
      secretAccessKey: need('R2_SECRET_ACCESS_KEY'),
    },
  })

  const names = new Map<string, PublishedNames>()
  const files: Upload[] = []
  const add = (kind: 'models' | 'previews', slug: string, file: string) => {
    const bytes = fs.readFileSync(path.join(OUT, kind, file))
    const name = hashedName(slug, path.extname(file).slice(1), bytes)
    files.push({
      key: objectKey(kind, name),
      file: path.join(OUT, kind, file),
      size: bytes.length,
      url: `${baseUrl}/${kind}/${name}`,
    })
    return name
  }
  for (const item of built.items) {
    const model = add('models', item.slug, item.model)
    const preview = item.preview ? add('previews', item.slug, item.preview) : undefined
    names.set(item.slug, { model, ...(preview ? { preview } : {}) })
  }

  const have = await existingKeys(s3, bucket)
  const todo = files.filter((f) => !have.has(f.key))
  const mb = (n: number) => (n / 1024 / 1024).toFixed(1)
  const todoBytes = todo.reduce((s, f) => s + f.size, 0)
  console.log(
    `${files.length} files (${mb(files.reduce((s, f) => s + f.size, 0))} MB) for ${built.items.length} items; ` +
      `${files.length - todo.length} already in the bucket, ${todo.length} to upload (${mb(todoBytes)} MB).`,
  )
  if (dry) return

  let done = 0
  await pool(todo, 8, async (f) => {
    const ext = path.extname(f.file).slice(1)
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: f.key,
        Body: fs.readFileSync(f.file),
        ContentType: CONTENT_TYPES[ext] ?? 'application/octet-stream',
        CacheControl: CACHE_CONTROL,
      }),
    )
    done++
    if (done % 20 === 0 || done === todo.length) console.log(`uploaded ${done}/${todo.length}`)
  })

  // Every file must be readable at its public address, with its size.
  const bad: string[] = []
  await pool(files, 8, async (f) => {
    const res = await fetch(f.url, { method: 'HEAD' })
    const length = Number(res.headers.get('content-length'))
    if (!res.ok || length !== f.size) bad.push(`${f.url}: ${res.status}, ${length} bytes`)
  })
  if (bad.length) throw new Error(`Not readable at the public URL:\n  ${bad.join('\n  ')}`)
  console.log(`checked: all ${files.length} files readable at ${baseUrl}`)

  const catalog = remoteCatalog(built, names, baseUrl)
  // Formatted as the repo's Prettier would (the file is committed).
  const options = await prettier.resolveConfig(REMOTE_CATALOG_FILE)
  const json = await prettier.format(JSON.stringify(catalog), { ...options, parser: 'json' })
  fs.writeFileSync(REMOTE_CATALOG_FILE, json)
  const problems = catalogProblems(readCatalog(REMOTE_CATALOG_FILE))
  if (problems.length) throw new Error(problems.join('\n'))
  console.log(
    `wrote ${path.relative(SERVER_ROOT, REMOTE_CATALOG_FILE)} (${catalog.items.length} items)`,
  )
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
