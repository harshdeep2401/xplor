// Measure the AI editor's model on fixed requests (P8.0; evalAssistantFacts.ts).
// Uses the model server/.env names (LLM_BASE_URL, LLM_MODEL, LLM_API_KEY):
//
//   npm run eval:assistant
//     [--model <name>]        another model at the same LLM_BASE_URL
//     [--local]               the local model instead (LLM_LOCAL_BASE_URL / _MODEL, P8.4)
//     [--only <id,id>]        just these cases
//     [--delay-ms <n>]        wait between requests (free tiers' requests per minute)
//     [--out results.json]    every case's answer (not committed)
//     [--save-baseline]       write the summary to assistant-baseline.json
//
// Prints the summary with the change against the committed baseline, then the
// cases it got wrong.
import fs from 'fs'
import path from 'path'
import { env } from '../config/env'
import {
  askForIntent,
  getAssistantProvider,
  getLocalProvider,
  LlmRateLimitedError,
  LlmUnavailableError,
  summarizeHome,
  INTENT_VERSION,
} from '../services/assistant'
import { PROMPT_VERSION } from '../services/assistant/prompt'
import { EVAL_HOMES } from './assistantEvalHomes'
import {
  compare,
  inDocumentTerms,
  selectionFor,
  summarize,
  type CaseResult,
  type EvalCase,
  type Summary,
} from './evalAssistantFacts'

const CASES = path.join(__dirname, 'assistant-cases.json')
const BASELINE = path.join(__dirname, 'assistant-baseline.json')

const args = process.argv.slice(2)
const option = (name: string) => {
  const at = args.indexOf(name)
  return at >= 0 ? args[at + 1] : undefined
}
const local = args.includes('--local')
const model = option('--model') ?? (local ? env.LLM_LOCAL_MODEL : env.LLM_MODEL)
const only = option('--only')?.split(',')
const delayMs = Number(option('--delay-ms') ?? 0)
const out = option('--out')

const provider = local
  ? getLocalProvider({ ...env, LLM_LOCAL_MODEL: model })
  : getAssistantProvider({ ...env, LLM_MODEL: model })
if (!provider) {
  console.error(
    local
      ? 'Set LLM_BASE_URL / LLM_MODEL and LLM_LOCAL_BASE_URL / LLM_LOCAL_MODEL in server/.env first.'
      : 'Set LLM_BASE_URL and LLM_MODEL in server/.env first.',
  )
  process.exit(1)
}
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function run() {
  const all = (JSON.parse(fs.readFileSync(CASES, 'utf8')) as { cases: EvalCase[] }).cases
  const cases = only ? all.filter((c) => only.includes(c.id)) : all
  const results: CaseResult[] = []
  let quotaHit = false
  for (const [n, c] of cases.entries()) {
    const home = EVAL_HOMES[c.home]
    const summary = summarizeHome(home, selectionFor(home, c.selected))
    let result: CaseResult | null = null
    for (let tries = 0; !result; tries++) {
      try {
        const answer = await askForIntent(provider!, summary, c.request)
        const got = answer.intent && inDocumentTerms(answer.intent, summary, home)
        result = {
          id: c.id,
          got,
          wrong: got ? compare(c.expect, got) : ['answer'],
          attempts: answer.attempts,
          ms: answer.ms,
          problems: answer.problems,
        }
      } catch (error) {
        // Free tiers limit requests per minute: wait and try again (3 times).
        if (error instanceof LlmRateLimitedError && tries < 3) {
          await sleep(error.retryAfterMs ?? 30_000)
          continue
        }
        // A busy hosted model (503 "high demand") or a dropped connection: try again shortly.
        const transient =
          error instanceof LlmUnavailableError &&
          !(error instanceof LlmRateLimitedError) &&
          (error.status === undefined || error.status >= 500)
        if (transient && tries < 3) {
          await sleep(10_000)
          continue
        }
        // Still limited after the retries: a daily quota. Stop rather than wait on every case.
        if (error instanceof LlmRateLimitedError) quotaHit = true
        const cause =
          error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : ''
        const message = (error instanceof Error ? error.message : String(error)) + cause
        result = {
          id: c.id,
          got: null,
          wrong: ['error'],
          attempts: 0,
          ms: 0,
          error: message,
          problems: [],
        }
      }
    }
    results.push(result)
    const mark = result.error ? 'ERR' : result.wrong.length ? 'x' : 'ok'
    console.log(
      `${String(n + 1).padStart(2)}/${cases.length} ${mark.padEnd(3)} ${c.id} (${result.ms} ms)`,
    )
    if (quotaHit) {
      console.log(`Stopped: the provider's quota is used up (${n + 1} of ${cases.length} cases).`)
      return { cases: cases.slice(0, n + 1), results, partial: true }
    }
    if (delayMs && n < cases.length - 1) await sleep(delayMs)
  }
  return { cases, results, partial: false }
}

void run().then(({ cases, results, partial }) => {
  const summary = summarize(cases, results)
  const baseline = fs.existsSync(BASELINE)
    ? (JSON.parse(fs.readFileSync(BASELINE, 'utf8')) as { runs: Record<string, Summary> }).runs
    : {}
  const was = baseline[provider!.name]
  const rates: (keyof Summary)[] = ['accuracy', 'actionAccuracy', 'invalidFirst', 'invalidFinal']
  console.log(`\n${provider!.name} (${INTENT_VERSION}, ${PROMPT_VERSION}), ${summary.cases} cases`)
  for (const key of [...rates, 'errors', 'p50Ms', 'p95Ms'] as const) {
    const show = (v: number) => (rates.includes(key) ? `${(v * 100).toFixed(1)}%` : String(v))
    const before = was && !only && !partial ? ` (baseline ${show(was[key] as number)})` : ''
    console.log(`  ${key}: ${show(summary[key] as number)}${before}`)
  }
  for (const [action, s] of Object.entries(summary.byAction)) {
    console.log(`  ${action}: ${s.correct}/${s.cases}`)
  }
  const failed = results.filter((r) => r.wrong.length)
  if (failed.length) console.log('\nWrong:')
  for (const r of failed) {
    const c = cases.find((x) => x.id === r.id)!
    const detail =
      r.error ??
      (r.got ? `${r.wrong.join(', ')}: ${JSON.stringify(r.got)}` : r.problems.join(' / '))
    console.log(`  ${r.id}: "${c.request}"\n    ${detail}`)
  }
  if (out) fs.writeFileSync(out, JSON.stringify({ summary, results }, null, 2) + '\n')
  if (args.includes('--save-baseline') && !only && !partial) {
    const runs = {
      ...baseline,
      [provider!.name]: { ...summary, intent: INTENT_VERSION, prompt: PROMPT_VERSION },
    }
    fs.writeFileSync(
      BASELINE,
      JSON.stringify({ about: 'npm run eval:assistant -- --save-baseline', runs }, null, 2) + '\n',
    )
    console.log(`\nSaved to ${path.relative(process.cwd(), BASELINE)}`)
  }
})
