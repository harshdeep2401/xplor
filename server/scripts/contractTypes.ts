// Generate the TypeScript types of the JSON-Schema contracts.
//
//   npm run contracts:types           write contracts/ts/*.ts
//   npm run contracts:types -- --check  fail (exit 1) if they're out of date (CI)
//
// contracts/*.schema.json are the source of truth; the generated files are
// committed and imported (type-only) by server and client, so nobody restates a
// contract by hand. Never edit contracts/ts/ — change the schema and regenerate.
import fs from 'fs'
import path from 'path'
import { compile, type JSONSchema } from 'json-schema-to-typescript'
import prettier from 'prettier'

const contractsDir = path.join(__dirname, '..', '..', 'contracts')
const outDir = path.join(contractsDir, 'ts')
const CONTRACTS = ['canvas-v2', 'scene-v1', 'detection-v1', 'home-v1']

// The generator predates draft 2020-12 and turns some valid constructs into
// odd types. Rewrite a copy of the schema (never the file) so it reads them as
// meant:
// - `{ $ref, description }` would become a fresh duplicate type (Vec31, Vec32…):
//   keep the bare $ref.
// - `prefixItems` (2020-12 tuples) becomes draft-07 `items: [...]`.
// - min/maxItems are ignored (option below), so a polygon is Vec2[], not a tuple.
function normalise(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(normalise)
  if (typeof node !== 'object' || node === null) return node
  const obj = node as Record<string, unknown>
  if (typeof obj.$ref === 'string') return { $ref: obj.$ref }
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(obj)) {
    if (key === 'prefixItems') {
      out.items = normalise(value)
      out.additionalItems = false
    } else if (key !== '$schema' && key !== '$id') {
      out[key] = normalise(value)
    }
  }
  return out
}

async function generate(name: string): Promise<string> {
  const file = path.join(contractsDir, `${name}.schema.json`)
  const schema = normalise(JSON.parse(fs.readFileSync(file, 'utf8'))) as JSONSchema
  const ts = await compile(schema, name, {
    bannerComment: '',
    additionalProperties: false,
    ignoreMinAndMaxItems: true,
    unreachableDefinitions: true,
    format: false,
    cwd: contractsDir,
  })
  const header =
    `// GENERATED from contracts/${name}.schema.json by \`npm run contracts:types\`\n` +
    '// (server). Do not edit: change the schema and regenerate.\n\n'
  const options = (await prettier.resolveConfig(file)) ?? {}
  return prettier.format(header + ts, { ...options, parser: 'typescript' })
}

async function main() {
  const check = process.argv.includes('--check')
  const stale: string[] = []
  fs.mkdirSync(outDir, { recursive: true })
  for (const name of CONTRACTS) {
    const target = path.join(outDir, `${name}.ts`)
    const wanted = await generate(name)
    const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null
    if (current === wanted) continue
    if (check) stale.push(path.relative(process.cwd(), target))
    else fs.writeFileSync(target, wanted)
  }
  if (stale.length) {
    console.error(`Out of date: ${stale.join(', ')}. Run \`npm run contracts:types\` in server/.`)
    process.exit(1)
  }
  console.log(check ? 'Contract types are up to date.' : 'Contract types written to contracts/ts/.')
}

void main()
