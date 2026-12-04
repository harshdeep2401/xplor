# Continue P8: small AI editor (live handoff)

If a chat runs out of context, the next one starts here. Read `CLAUDE.md`, then
`docs/plans/product-plan.md` §P8, `docs/plans/continue-p6.md` (the recommender and its
placement, which P8 reuses), then this file.

**State (2026-12-04): design agreed, nothing built yet.** Order fixed by the user: P6, then P8,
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
  compatible endpoint falls short (check in P8.0).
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
- A Gemini API key in `server/.env` (the user adds it; never printed): before P8.0's eval.

## Steps (proposed; each ends in a stop for review and commit)

| Step | Status | What |
|---|---|---|
| P8.0 Measure | not started | intent schema v1, ~50 test requests with expected intents, `eval:assistant`, the `openai-compatible` adapter; Gemini baseline (accuracy, invalid JSON, latency) |
| P8.1 Resolve | not started | intents → `@xplor/home` commands, deterministic, tested with no model (names → ids, placement from the recommender, refusals) |
| P8.2 API | not started | `POST /api/projects/:id/assistant`, quota, timeouts, "not available" |
| P8.3 Panel | not started | chat panel in 2D and 3D, preview, Apply (one undo) / Discard, e2e with a fake model |
| P8.4 Local model | not started | the GPU PC's model through the tunnel; the eval compared with Gemini |
| P8.5 Done | not started | full DoD, docs |
