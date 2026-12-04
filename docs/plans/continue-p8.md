# Continue P8: small AI editor (live handoff)

If a chat runs out of context, the next one starts here. Read `CLAUDE.md`, then
`docs/plans/product-plan.md` §P8, `docs/plans/continue-p6.md` (the recommender and its
placement, which P8 reuses), then this file.

**State (2026-12-04): P8.0 and P8.1 done** (intent-v2, the `openai-compatible` adapter, `npm run
eval:assistant` at 56 / 56 on `gemini-3.5-flash-lite`; `resolve.ts` turns intents into checked
home commands; results and findings below). Next: P8.2 API. Order fixed by the user: P6, then P8,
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

5. **(P8.1) Keep all 8 actions** of intent-v1 (add, move, rotate, delete, recolor, restyle,
   renameRoom, suggest; `none` refuses).
6. **(P8.1) Furniture not in the library is refused by name:** `what: "other"` plus the
   user's words (`otherWhat`); the answer says "I can't add a piano yet: it isn't in the
   furniture library."
7. **(P8.1) No space where asked:** place at the best free spot in the same room and say so
   ("There's no space facing the TV, so I put it …"); the preview lets the user discard it.
8. **(P8.1) The server writes refusals:** the model's `reply` is shown for a change it can make
   and for `none`; when the server refuses (no space at all, unknown item, would conflict) it
   shows its own fixed sentence, so a model can never claim a change that didn't happen.

## Still open (ask when the step comes)

- The local model and how it runs on the GPU PC (Ollama or llama.cpp; a 7–8B instruct model,
  e.g. Qwen 2.5 7B, next to the segmentation model in memory, or loaded on demand): P8.4.
- Quota numbers per user: with P7.
- ~~A Gemini API key in `server/.env`~~: added 2026-12-04 (`LLM_API_KEY`; never printed).

## Steps (proposed; each ends in a stop for review and commit)

| Step | Status | What |
|---|---|---|
| P8.0 Measure | done 2026-12-04 | intent schema v1, ~50 test requests with expected intents, `eval:assistant`, the `openai-compatible` adapter; Gemini baseline (accuracy, invalid JSON, latency) |
| P8.1 Resolve | done 2026-12-04 | intents → `@xplor/home` commands, deterministic, tested with no model (names → ids, placement from the recommender, refusals) |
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

## P8.1 results (2026-12-04)

Built: `server/services/assistant/resolve.ts` `resolveIntent({ home, summary, intent, catalog })`
→ `change` (one command `applyHomeCommand` accepted, the reply, the piece to select), `suggest`
(a room id) or `refuse` (reason code + the server's sentence). Model-free and deterministic.

- **Placement** reuses the recommender: `ruleBased.ts` `roomForPlacing` (one room's space, as
  the recommender sees it) and the scored placer (`placeScored`) with a new
  `PlaceRequest.prefer` cost: BREAK when a spot isn't near / facing the target, plus a little
  per metre. Passes: clean and as asked → clean anywhere in the room (reply says so, answer 7)
  → least bad, as asked if it can be. Up to 4 library sizes of a piece are tried, the home's
  style first. Roles of existing pieces come from their catalog entry, else their name
  ("Double bed" → bed).
- **Intent-v2 / prompt-v2:** `what: other` + `otherWhat` (answer 6). The eval counts it as the
  refusal it becomes. Re-measured: **56 / 56 (100%)** on `gemini-3.5-flash-lite` (was 55 / 56;
  "turn the dining table around" now 180°), 0 invalid, 0 errors, p50 2.1 s / p95 8.9 s
  (one run; the free tier's latency varies). Baseline updated.
- **Model-free check:** `resolve.test.ts` resolves every expected intent of the 56 eval cases
  (a perfect model's answers): all resolve to an accepted change / suggestion / the model's
  refusal, except two honest refusals the eval homes cause (their furniture is not from the
  library, so restyling one room has nothing to swap; the eval kitchen has no counter for a
  microwave).

Findings and choices made while building (the user may want to revisit):
- **What stands on a piece goes with it**: moved and turned with it, deleted with it (the reply
  adds ""Table lamp" on it goes too."), rather than left floating.
- **Only pieces that stand ON something need it** (lamp, TV, monitor, microwave): refused with
  "A microwave stands on a counter cabinet, and "Kitchen" has none yet: add one first." A
  coffee table with no sofa goes in the middle, a chair with no table by a wall.
- **A turn that hits a wall is nudged** up to 1 m within its room ("It moves a little to fit.");
  refused with the home's reason only when nothing fits.
- **"Make the sofa face the TV"** in the same room with no free wall facing it turns the sofa
  where it stands (the eval flat has no free 2.1 m of living-room wall).
- Placing one piece takes ~60 ms (the whole 56-case check runs in well under a second), so P8.2
  can call it on the request thread; to re-check there with a big home.
- Placement uses the rules-v2 placer whatever `RECOMMENDER` says (v1 has no scoring).
