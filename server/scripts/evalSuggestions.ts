// Measure the furniture recommenders on a fixed set of plans (P6.0; see
// evalSuggestionsFacts.ts). The plans come from the AI service's export:
//
//   (Ai-service/) uv run python eval/export_rooms.py --data D:/TrainXPLOR/data/processed/test
//   (server/)     npm run eval:suggestions -- ../Ai-service/eval/results/rooms.json
//                   [--out results.json]    every plan's numbers (not committed)
//                   [--save-baseline]       write the summary to suggestions-baseline.json
//
// Prints a summary per recommender (singles, then groups), with the change against the committed
// baseline (scripts/suggestions-baseline.json).
import fs from 'fs'
import path from 'path'
import { readCatalogs } from '../services/catalogSeed'
import { ruleBasedRecommender } from '../services/recommender/ruleBased'
import { scoredRecommender } from '../services/recommender/scoredPlacement'
import { catalogItems, evalSuggestions, type EvalInput, type Summary } from './evalSuggestionsFacts'

const BASELINE = path.join(__dirname, 'suggestions-baseline.json')

const args = process.argv.slice(2)
const file = args.find((a) => !a.startsWith('--'))
if (!file) {
  console.error(
    'Usage: npm run eval:suggestions -- <rooms.json> [--out results.json] [--save-baseline]',
  )
  process.exit(1)
}
const outAt = args.indexOf('--out')
const out = outAt >= 0 ? args[outAt + 1] : undefined

const input = JSON.parse(fs.readFileSync(file, 'utf8')) as EvalInput
// Each recommender twice: every single piece added one by one, and every
// group added with one click (P6.2).
const result = evalSuggestions(
  input,
  [ruleBasedRecommender, scoredRecommender],
  catalogItems(readCatalogs()),
  undefined,
  ['singles', 'groups'],
)

const baseline: Record<string, Summary> = fs.existsSync(BASELINE)
  ? (JSON.parse(fs.readFileSync(BASELINE, 'utf8')) as { summary: Record<string, Summary> }).summary
  : {}

// Rates as percentages, counts as they are; the change against the baseline in brackets.
const RATES = new Set<keyof Summary>([
  'essentials',
  'roomsComplete',
  'blockedDoors',
  'blockedWindows',
  'clearanceMisses',
  'unreachable',
  'doorsCut',
  'facingOk',
  'inStyle',
  'otherStyle',
])
const show = (key: Shown, v: number) => (RATES.has(key) ? `${(v * 100).toFixed(1)}%` : String(v))

type Shown = Exclude<keyof Summary, 'roles'>
const keys = Object.keys(Object.values(result.summary)[0] ?? {}).filter(
  (k) => k !== 'roles',
) as Shown[]
console.log(`Plans: ${Object.keys(input.plans).length}, skipped ${result.skipped.length}`)
console.log(`| | ${keys.join(' | ')} |`)
console.log(`|---|${keys.map(() => '---').join('|')}|`)
for (const [name, s] of Object.entries(result.summary)) {
  const was = baseline[name]
  const cells = keys.map((k) => {
    const delta = was && was[k] !== s[k] && k !== 'msPerPlan' ? ` (${show(k, was[k])})` : ''
    return show(k, s[k]) + delta
  })
  console.log(`| ${name} | ${cells.join(' | ')} |`)
}

// Problems per role, most pieces first (share of that role's pieces).
for (const [name, s] of Object.entries(result.summary)) {
  console.log(`
${name} per role: pieces | in a doorway | blocks a window | clearance | cut off`)
  const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '-')
  for (const [role, t] of Object.entries(s.roles).sort((a, b) => b[1].pieces - a[1].pieces))
    console.log(
      `| ${role} | ${t.pieces} | ${pct(t.door, t.pieces)} | ${pct(t.window, t.pieces)} | ${pct(t.clearance, t.pieces)} | ${pct(t.unreachable, t.pieces)} |`,
    )
}

if (out) fs.writeFileSync(out, JSON.stringify(result, null, 2))
if (args.includes('--save-baseline')) {
  const saved = { split: result.split, skipped: result.skipped.length, summary: result.summary }
  fs.writeFileSync(BASELINE, `${JSON.stringify(saved, null, 2)}\n`)
  console.log(`Baseline saved to ${BASELINE}`)
}
