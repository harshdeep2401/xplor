# Continue P8: small AI editor (live handoff)

If a chat runs out of context, the next one starts here. Read `CLAUDE.md`, then
`docs/plans/product-plan.md` §P8, `docs/plans/continue-p6.md` (the recommender and its
placement, which P8 reuses), then this file.

**State (2026-12-05): P8 minimum done (P8.0–P8.3, P8.5); P8.4 local model parked by the user** (intent-v2, the `openai-compatible` adapter, `npm run
eval:assistant` at 56 / 56 on `gemini-3.5-flash-lite`; `resolve.ts` turns intents into checked
home commands; `POST /api/projects/:id/assistant` with a time budget, a quota and "not available";
results and findings below; P8.2b: `gemini-3.1-flash-lite` answers when the main model is not
available; P8.3: the chat panel in both views, preview, Apply / Discard; P8.4: the chain
main → fallback → local is built and tested but off (no `LLM_LOCAL_*` set); the user parked the
Gemma download, its eval and the tunnel route on 2026-12-05 to move on to deployment (P7)).
Next: P7. Order fixed by the user: P6, then P8,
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
3. ~~**No fallback**~~ **Changed by the user 2026-12-04 (after P8.2): there should be a fallback
   model.** When the main model can't answer, the request goes to a second configured model.
   Built in P8.2b (details: answer 11).
   (Was: when the configured model is unreachable (the GPU PC off), the assistant
   says it's not available right now; the rest of the editor works. Nothing goes to a hosted
   API the configuration didn't name.)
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

9. **(P8.2) Quota until P7:** 50 answered assistant requests per user per hour
   (`ASSISTANT_LIMIT_PER_HOUR`).

10. **(P8.2) The chat panel is always shown** in the editor; every message goes to the model
    the server is configured with (Gemini now). No status check to hide it.

11. **(P8.2b) The fallback model** (user, 2026-12-04): **another Gemini lite model only**;
    used on **availability failures only** (unreachable, timeout, 503, 429), never for an
    unusable answer; built as its own step before P8.3; whether a hosted fallback is allowed
    for real beta users is **decided at P7** with the main model (answer 1).

12. **(P8.4) Local model** (user, 2026-12-04): **Ollama** (least setup; llama.cpp's own server
    is only a few percent faster), model **Gemma 4** (`gemma4:26b` = 26B-A4B, the one measured
    hosted in P8.0), **kept loaded** on the GPU PC.
13. **(P8.4) Order: free Gemini main → Gemini fallback → the local model as the last resort**,
    used when both hosted models are not available or have used up too much time (so the local
    model keeps a reserved share of the time budget). The local model is not the main model.

## Still open (ask when the step comes)

- Hosted models (main and fallback) for real beta users: at P7 (answers 1 and 11).

- Quota numbers per user: with P7.
- ~~A Gemini API key in `server/.env`~~: added 2026-12-04 (`LLM_API_KEY`; never printed).

## Steps (proposed; each ends in a stop for review and commit)

| Step | Status | What |
|---|---|---|
| P8.0 Measure | done 2026-12-04 | intent schema v1, ~50 test requests with expected intents, `eval:assistant`, the `openai-compatible` adapter; Gemini baseline (accuracy, invalid JSON, latency) |
| P8.1 Resolve | done 2026-12-04 | intents → `@xplor/home` commands, deterministic, tested with no model (names → ids, placement from the recommender, refusals) |
| P8.2 API | done 2026-12-04 | `POST /api/projects/:id/assistant`, quota, timeouts, "not available" |
| P8.2b Fallback | done 2026-12-04 | a second model (`LLM_FALLBACK_MODEL`) when the main one is not available |
| P8.3 Panel | done 2026-12-04 | chat panel in 2D and 3D, preview, Apply (one undo) / Discard, e2e with a fake model |
| P8.4 Local model | parked 2026-12-05 (code done, off; stand-in measured; Gemma download, its eval and the tunnel route later) | the GPU PC's model through the tunnel; the eval compared with Gemini |
| P8.5 Done | done 2026-12-05 | full DoD, docs |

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

## P8.2 results (2026-12-04)

Built: `POST /api/projects/:id/assistant` (`controllers/assistantController.ts`; body
`assistantBody`: `{ home, message (trimmed, 1–500 chars), selectedItemId?, selectedRoomId? }`),
`services/assistant/answer.ts` `answerRequest` (summary → `askForIntent` → `resolveIntent`, plus
facts for the log), `assistantLimiter`, `replaceAssistantProvider` for tests.

- **Answer:** 200 with the resolution as P8.1 defined it (`change` + command + `select`,
  `suggest` + `roomId`, `refuse` + `reason` + `reply`), plus `refuse` / `unclear` with the
  server's sentence when even the repaired answer can't be used. Nothing is stored.
- **Time:** `LLM_TIMEOUT_MS` (20 s) is now the budget of the whole request: the first question
  gets all of it, the repair what is left, and no repair under 1 s left (then `unclear`). Before,
  a slow model plus a repair could take 40 s.
- **Not available:** no model configured → 503 `ASSISTANT_OFF`; unreachable, too slow, an error
  status or the provider's 429 → 503 `ASSISTANT_UNAVAILABLE` "The assistant is not available
  right now. Please try again in a few minutes; everything else works as usual." No retry (the
  user can ask again) and never another model.
- **Quota:** `assistantLimiter`, per user, `ASSISTANT_LIMIT_PER_HOUR` (default 50, the user's choice 2026-12-04) counted in
  the rate-limit store (memory or Redis). Only answered requests count (`successesOnly`, new in
  `createLimiter`): a 503 or a bad body spends nothing. A placeholder number until P7 sets quotas.
- **Logs:** provider name, action, attempts, model and resolve ms, outcome and reason; a failure
  logs the status and the start of the provider's message. Never the user's words.
- **Resolve stays on the request thread:** timed on the 10 biggest test plans furnished by the
  recommender (110–146 pieces, up to 146 walls, 26 rooms): p50 54 ms, max 314 ms (the first call,
  warm-up included), against ~3 s for the model.
- **Live check** (the eval's synthetic flat, `gemini-3.5-flash-lite`, 5 requests through
  `answerRequest`): 4 answered in 3.1–4.8 s (an armchair "next to the window" placed elsewhere in
  the bedroom with the server's sentence; desk turned; sofa recoloured; a grand piano refused as
  not in the library), every change accepted by `applyHomeCommand`; 1 got Google's 503 "high
  demand" after 4.1 s, which the API turns into `ASSISTANT_UNAVAILABLE`. The free tier's
  capacity is the main risk for a live demo on it.
- Tests: `answer.test.ts` (5), `index.test.ts` budget (2), `security.test.ts` `successesOnly`
  (1), `tests/integration/assistant.test.ts` (5: a library add whose command the home accepts,
  suggest / model refusal / unclear, off, unavailable ×3, body / owner / signed out).

For P8.3: the panel is always shown (answer 10); `ASSISTANT_OFF` only shows as a message if a
server is ever started without `LLM_*`.

## P8.2b results (2026-12-04): the fallback model

Built: env `LLM_FALLBACK_MODEL` (+ optional `LLM_FALLBACK_BASE_URL` / `LLM_FALLBACK_API_KEY`,
else the main model's), `index.ts` `getFallbackProvider` / `getAssistantModels` / `askModels`
/ `BothUnavailableError`; `answerRequest` and the controller take `{ main, fallback? }`
(`replaceAssistantModels` in tests, was `replaceAssistantProvider`).

- **When:** the main model throws `LlmUnavailableError` (unreachable, timeout, an error status,
  429). The whole ask (first question + repair) runs once on the fallback; the repair stays
  with the model that answered first. An unusable answer, or any other error, never goes to
  the fallback. Both down: 503 `ASSISTANT_UNAVAILABLE` as before.
- **Time:** with a fallback, the main model gets 60% of `LLM_TIMEOUT_MS` (12 of 20 s;
  flash-lite's p95 was 8.9 s), the fallback what is left (≥ 8 s after a hang, nearly all of it
  after a quick 503 / 429); none under 1 s left → 503. Choice made while building: a main
  model that hangs must not use up the fallback's time.
- **Logs:** `model` (the one that answered), `fallback: true` and a warning with the main
  model's status / message when it was passed over; both failures logged when both are down.
- **Which model (measured, `npm run eval:assistant -- --model ...`, one run each):**

| Model (same free key) | Correct | Invalid | Errors | p50 / p95 |
|---|---|---|---|---|
| `gemini-3.1-flash-lite` (**the fallback**) | 55 / 56 (98.2%), actions 100% | 0% | 0 | 1.4 s / 12.0 s |
| `gemini-2.5-flash-lite` | closed to new keys (404 "no longer available to new users") | | | |

  Its one miss is the one flash-lite had before prompt-v2: "turn the dining table around" →
  90°. Also listed for the key: `gemini-3.1-flash-lite-preview` and `gemini-flash-lite-latest`
  (probably an alias of the main model, so the same capacity; not used). Not saved to
  `assistant-baseline.json` (that would spend another 56 requests).
- `server/.env` now has `LLM_FALLBACK_MODEL=gemini-3.1-flash-lite` (same address and key).
- **Live check:** the main model set to a name that doesn't exist (404) and the real fallback,
  3 requests through `answerRequest`: all answered by `gemini-3.1-flash-lite` (2 changes, the
  piano refused), 1.7–5.0 s each.
- Not checked: both Gemini models busy at the same moment (Google's 503s are per model, but
  one bad hour may hit both); the fallback's own free-tier daily quota (no quota hit in this
  session).
- Tests: `index.test.ts` +7 (config, address / key, askModels: main answers, fallback answers
  with what is left, an unusable answer is not a reason, both down / no fallback / a bug, a
  hang), `env.test.ts` +1, `answer.test.ts` +1, `tests/integration/assistant.test.ts` +1
  (fallback answers 200; both down 503).

## P8.3 results (2026-12-04): the panel

Built (client): `services/assistant.ts` `askAssistant` + `apiSchemas.ts` `assistantAnswer`
(change / suggest / refuse; `reason` left open), `pages/home/useAssistant.ts` (held by
`EditorPage`, passed to both views as `assistant`), `components/Editor/AssistantPanel.tsx` at the
top of the right sidebar in 2D (`PropertiesSidebar` `assistant` slot) and 3D, above Suggestions.

- **Flow:** the user types (1–500 chars, Enter or Send); one request at a time ("Thinking…").
  `change` → the reply with **Apply / Discard**, the change drawn in the open view through
  `editor.preview` (no undo step, nothing saved). Apply = one `dispatch` (one undo step,
  autosaved), then the piece in `select` is selected. Discard, or a new request, drops it.
  `suggest` → the reply, and the Suggestions panel turns to that room. `refuse` → the reply only
  (the server's sentence, answer 8). 503 / quota / network → the server's sentence in red.
- **Choices made while building** (the user may want to revisit): the chat lives on the page,
  so it and a pending change survive the 2D / 3D switch; the conversation is kept for the visit
  only (never stored, last 40 messages); what is sent is the committed home (not a gesture in
  progress) and, as "this", a single selected furniture piece (rooms can't be selected in either
  view, so `selectedRoomId` is never sent); a gesture or another edit ends the preview and
  "Show" brings it back; a change that no longer fits (an edit made while the answer was on its
  way) says "It no longer fits the plan: …" and offers no Apply.
- **Tests:** `AssistantPanel.test.tsx` (8: preview then Apply as one undo step and select;
  Discard; a new request discards; Show after another edit; no longer fits, at Show and on
  arrival; suggest; not available; empty message), `services.test.ts` +1 (request body, an
  answer of another shape refused). e2e `assistant.spec.ts` (2) against a fake OpenAI-compatible
  model (`e2e/fakeLlm.mjs`, port 5302, `LLM_BASE_URL` in `playwright.config.ts`) and the server's
  real resolve: 2D sofa shown, not saved, applied (saved in the living room, no conflict), one
  undo; a piano refused by the server; "busy" → not available; the chat still there in 3D. 3D:
  Discard saves nothing; "ideas for the bedroom" turns Suggestions to the bedroom; a sofa
  applied, saved and selected.
- Not covered: the preview is checked in the document the views draw (unit test) and by eye
  (a 2D screenshot), not in pixels by e2e; the real Gemini models were not called in this step.

## P8.4 progress (2026-12-05): the local model as the last resort

Built (server): env `LLM_LOCAL_BASE_URL` / `LLM_LOCAL_MODEL` / `LLM_LOCAL_API_KEY` /
`LLM_LOCAL_KEEP_ALIVE` / `LLM_LOCAL_REASONING_EFFORT` / `LLM_LOCAL_RESERVE_MS` (default 8000;
must be under `LLM_TIMEOUT_MS`; the local model needs a main model). `index.ts`:
`getLocalProvider`, `modelDeadlines`, `askModels` is now a chain main → fallback → local
(`ModelFailure`, `ModelsUnavailableError` replace `BothUnavailableError`; facts carry
`passedOver`). Deadlines from the start of the request: the hosted models share
`LLM_TIMEOUT_MS − LLM_LOCAL_RESERVE_MS` (main 60% of it with a fallback), the local model has
until the end. The main model is always asked; a later one only with ≥ 1 s left. Only "not
available" moves on, never an unusable answer. `provider.ts` sends `keep_alive` (Ollama: `-1` =
stay loaded; checked: `ollama ps` shows "Forever" through the OpenAI-compatible endpoint).
`server.ts` warms the local model at start and every 15 minutes (`keepLocalModelWarm`), because
a cold load took **79 s** (qwen3:30b). `npm run eval:assistant -- --local [--model x]`. Tests:
`index.test.ts` +6, `env.test.ts` +1; 134 / 134 assistant + env tests pass.

Measured with a stand-in while Gemma downloads (`qwen3:30b`, 30B MoE ~3B active, 18 GB, like
Gemma 4 26B-A4B; Ollama 0.40.21 on the P6000, context 4096; our prompt is 964 tokens):

| qwen3:30b local | Correct | Invalid after repair | Errors | p50 / p95 |
|---|---|---|---|---|
| thinking on (default) | 54 / 56 (96.4%) | 0% | 0 | 7.3 s / 22.1 s |
| `LLM_LOCAL_REASONING_EFFORT=none` | 47 / 56 (83.9%) | 16.1% | 0 | 1.0 s / 1.6 s |

With thinking off every miss is a missing field (the server refuses it, no wrong change).
GPU memory with qwen3:30b loaded and the segmentation model running its eval (5 plans, cuda):
peak **19.5 of 23 GB**. `qwen3:14b` (dense) was worse: 0 / 3, it put the furniture in `name`.

Findings:
- 2026-12-05 00:28 the Ollama app's model location was changed to `D:\Ollama_models` (C: has
  15 GB free; Gemma needs 18.7 GB), which restarted Ollama and cut the first download. The old
  models are still in `C:\Users\PC\.ollama\models`; `qwen3:30b` was copied (not moved) to D:.
- Downloads run at ~1.6–2 MB/s and the connection drops at times (Neon "can't reach database"
  in three server integration tests during the download; two passed on a rerun, the DXF one
  kept hitting the network error).

**Parked by the user 2026-12-05** ("download and implement the local model later on"): the
download was stopped (the partial one stays in `D:\Ollama_models`, `ollama pull gemma4:26b`
resumes it) and qwen3:30b unloaded from the GPU. When it resumes: Gemma 4 (`gemma4:26b`) eval with and without thinking; choose
`LLM_LOCAL_RESERVE_MS` / `LLM_TIMEOUT_MS` from its numbers; the production route to Ollama
through the tunnel (Ollama has no authentication: ask the user); docs/05; full checks.
