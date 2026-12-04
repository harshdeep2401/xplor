# Continue P8: small AI editor (live handoff)

If a chat runs out of context, the next one starts here. Read `CLAUDE.md`, then
`docs/plans/product-plan.md` §P8, `docs/plans/continue-p6.md` (the recommender and its
placement, which P8 reuses), then this file.

**State (2026-12-04): P8.0 done** (intent-v1, the `openai-compatible` adapter, `npm run
eval:assistant`, baseline on `gemini-3.5-flash-lite`; results and findings below). Order fixed by the user: P6, then P8,
then P7. Method as in P1 to P6: measure first, change one thing, measure again, stop for review
and commit after each step.

## Design (agreed 2026-12-04)

- **The model never edits the home.** It answers with a small **intent** in a fixed JSON
  schema (e.g. `{ "action": "add", "what": "sofa", "room": "living room", "facing": "tv" }`),
  5–8 kinds (§P8: add, move, rotate, delete, restyle room, rename / retype room, suggest for
  this room). The server validates it (Zod), resolves names to ids, places with the
  recommender's geometry (the model never invents coordinates), builds `@xplor/home` commands
  and checks them with `applyHomeCommand`. A weak model can only propose a wrong but valid
  change, never a broken document.
- **Server only.** The browser talks to our API, never to a model; keys stay in server env.
- **Provider behind one interface** (`server/services/assistant/`, like the `Recommender`):
  one `openai-compatible` adapter covers Gemini (its OpenAI-compatible endpoint), Ollama,
  llama.cpp server, vLLM, LM Studio, OpenRouter, Groq. Chosen by `LLM_BASE_URL`, `LLM_MODEL`,
  `LLM_API_KEY`. JSON-schema output where the provider supports it; the server validates
  every answer anyway and asks once for a repair. A native Gemini adapter only if the
  compatible endpoint falls short (checked in P8.0: it does not; JSON-schema mode works).
- **Context:** a compact summary of the home (rooms, items, style), not the document.
- **Swaps are decided by numbers:** ~50 requests with expected intents; `npm run
  eval:assistant` against any provider reports accuracy, invalid-JSON rate and latency.
- **UX:** chat panel, each answer previewed, Apply / Discard; Apply = one batch command, one
  undo step. Per-user quota; "not available right now" when the model can't be reached.

## Answers (user, 2026-12-04)

1. **Gemini's free API for development and demos only.** Real beta users get the local model
   or a paid tier, decided at launch (P7). (The free tier may let Google use what is sent.)
   This changes product-plan §1 "AI editor model: a small local LLM" to: hosted API while
   building, local or paid for users.
2. **Switching = server config + restart** (`LLM_BASE_URL` / `LLM_MODEL` / `LLM_API_KEY`); no
   admin UI, keys never stored in the database.
3. **No fallback:** when the configured model is unreachable (the GPU PC off), the assistant
   says it's not available right now; the rest of the editor works. Nothing goes to a hosted
   API the configuration didn't name.
4. **Panel in 2D and 3D** (as the suggestions panel in P6), the preview drawn in the open view.

## Still open (ask when the step comes)

- The local model and how it runs on the GPU PC (Ollama or llama.cpp; a 7–8B instruct model,
  e.g. Qwen 2.5 7B, next to the segmentation model in memory, or loaded on demand): P8.4.
- The exact intent list and phrasing of refusals ("I can't do that yet"): P8.1.
- Quota numbers per user: with P7.
- ~~A Gemini API key in `server/.env`~~: added 2026-12-04 (`LLM_API_KEY`; never printed).

## Steps (proposed; each ends in a stop for review and commit)

| Step | Status | What |
|---|---|---|
| P8.0 Measure | done 2026-12-04 | intent schema v1, ~50 test requests with expected intents, `eval:assistant`, the `openai-compatible` adapter; Gemini baseline (accuracy, invalid JSON, latency) |
| P8.1 Resolve | not started | intents → `@xplor/home` commands, deterministic, tested with no model (names → ids, placement from the recommender, refusals) |
| P8.2 API | not started | `POST /api/projects/:id/assistant`, quota, timeouts, "not available" |
| P8.3 Panel | not started | chat panel in 2D and 3D, preview, Apply (one undo) / Discard, e2e with a fake model |
| P8.4 Local model | not started | the GPU PC's model through the tunnel; the eval compared with Gemini |
| P8.5 Done | not started | full DoD, docs |

## P8.0 results (2026-12-04)

Built: `server/services/assistant/` (`intent.ts` intent-v1 + its JSON Schema and `checkIntent`;
`summary.ts` the home in short ids; `prompt.ts` prompt-v1; `provider.ts` the `openai-compatible`
adapter; `index.ts` `getAssistantProvider` + `askForIntent` with one repair), env `LLM_*`
(`config/env.ts`, `.env.example`), and the eval: 56 requests on two hand-built homes
(`scripts/assistant-cases.json`, `scripts/assistantEvalHomes.ts`; every action, 7 refusals,
4 using the selection), `scripts/evalAssistant.ts` + `evalAssistantFacts.ts` (tested), baseline
in `scripts/assistant-baseline.json`.

**Intent v1** (one flat object): `add` (what = a recommender role, room?, target + relation
near / facing?), `move` (item, room or target), `rotate` (item, degrees or target), `delete`,
`recolor` (#rrggbb), `restyle` (style, room?), `renameRoom` (room, name: the type follows the
name), `suggest` (room), `none` (reply says why). Every answer carries `reply`, one sentence for
the user. One action per request.

| Model (Gemini's OpenAI-compatible endpoint, free key) | Correct | Action right | Invalid first / after repair | Errors | p50 / p95 |
|---|---|---|---|---|---|
| `gemini-3.5-flash-lite` (baseline) | **55 / 56 (98.2%)** | 100% | 0% / 0% | 0 | 3.2 s / 6.7 s |
| `gemini-3.5-flash` | 19 / 19 before the quota ran out | | | | ~2 s |
| `gemma-4-26b-a4b-it` (hosted) | 37 of the 38 answered | | 5.4% / 0% | 18 (Google's 503 "high demand", timeouts) | 1.8 s / 4.1 s |

Findings:
- **Free-tier quota:** `gemini-3.5-flash` allows **20 requests per day** (served as
  gemini-3.6-flash), less than one eval run; `gemini-2.5-flash` is closed to new keys. The
  dev model is therefore `gemini-3.5-flash-lite` (no quota hit in ~170 requests today). The eval
  stops when a quota is used up and retries 503s and dropped connections (3 times, 10 s).
- **Hosted capacity is flaky:** 503 "high demand" on both models at times, worst for Gemma.
  P8.2 must say "not available right now" fast rather than make the user wait on retries.
- **Thinking models** put `<thought>…</thought>` (Gemma via Gemini) or `<think>…</think>` (Qwen,
  DeepSeek) before the JSON: stripped before parsing.
- **The only misses:** "turn the dining table around" → 90° (flash-lite; should be 180);
  "add a piano" → a dining table (Gemma): the `what` list forces a role, so a weak model picks
  the nearest instead of refusing. Worth a `what: "other"` choice (or the item's own words)
  in P8.1 so it can refuse; decide with the intent list.
- **Gemma 4 26B-A4B** (MoE, 4B active) answered as well as flash-lite whenever it answered, so
  it is a candidate for the GPU PC in P8.4 next to Qwen 2.5 7B (memory on the P6000 to check).
- The eval needs the network; a drop mid-run shows as errors ("could not be reached").

