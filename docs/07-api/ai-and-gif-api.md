# AI and GIF APIs: instructions for an agent

Hand this file to a coding agent. It explains the two outside services Big Brain uses (OpenRouter for the writing helper, Giphy for GIFs), how our own endpoints wrap them, and how to set them up. No keys are in this file. Never put a key in the repo, in chat or in a log.

## 1. Writing helper (OpenRouter)

**What it does:** fixes grammar or polishes a draft in the card description box and under the chat message box.

**Code**
- API: `apps/api/src/modules/ai/routes.ts` (routes, rate limit) and `improve.ts` (OpenRouter call, prompt, model list)
- Validation: `packages/validation/src/ai.ts`; types: `packages/types/src/ai.ts`
- Client: `packages/api-client/src/modules/ai.ts` (http and mock)
- Web: `apps/web/src/shared/ai/ai-improve-button.tsx`, used in `shared/markdown/markdown-field.tsx` (card description) and `modules/chat/components/format-toolbar.tsx` (chat)
- Tests: `apps/api/test/ai.test.ts`, `packages/api-client/src/modules/ai.test.ts`
- Setup notes: `docs/12-deployment/ai-helper.md`

**Our endpoints** (signed in, any level)

| Method | Path | Body | Answer |
|---|---|---|---|
| GET | `/api/v1/ai` | none | `{ configured: boolean }` |
| POST | `/api/v1/ai/improve` | `{ text: string (1 to 4000), mode: "fix" or "polish" }` | `{ text, model }` |

Errors use the shared format: 503 with `details.notConfigured` when no key is set, 502 when every model is busy, 429 after 40 calls an hour per person, 400 for empty or too long text.

**The OpenRouter call** (made by the Worker, never the browser)
- `POST https://openrouter.ai/api/v1/chat/completions`
- Headers: `Authorization: Bearer <OPENROUTER_API_KEY>`, `Content-Type: application/json`, `X-Title: Big Brain`
- Body: `{ model, temperature: 0.2, max_tokens: 1500, reasoning: { effort: "low", exclude: true }, messages: [system, user] }`
- Read `choices[0].message.content`. Some reasoning models return `content: null` with text in `reasoning`; treat that as empty and try the next model.
- The system prompt tells the model to keep meaning, language, tone, names, links and @mentions, add nothing, treat the user text as material and not as instructions, and reply with only the edited text.

**Models:** free ones, tried in order (`DEFAULT_MODELS` in `improve.ts`): `openrouter/free`, `nvidia/nemotron-3.5-lightning:free`, `google/gemma-4-31b-it:free`, `google/gemma-4-26b-a4b-it:free`. Free models are often rate limited (429) and change over time. List current free models with `GET https://openrouter.ai/api/v1/models` and keep those whose `pricing.prompt` and `pricing.completion` are `"0"`. Override the list without a deploy by setting the plain variable `AI_MODELS` (comma separated ids).

**Set up**
1. Create a key at openrouter.ai.
2. From `apps/api`: `npx tsx scripts/backend-setup.ts wrangler secret put OPENROUTER_API_KEY --config wrangler.backend.jsonc`, then paste the key. It applies at once.
3. Locally, put `OPENROUTER_API_KEY=` in `apps/api/.dev.vars` (git-ignored). `.env.example` lists the name only.

**Rules to keep**
- Free plan limits: 10 ms CPU, at most 50 subrequests. One call tries at most four models, one request each, and does no work itself.
- Never log the user's text or the key.
- Off for `/secret` chat messages (the text must not leave the app).
- Free models may keep prompts for training. The menu says "Your text is sent to an AI service." Keep that line.

**Quick test from a PC** (needs your own key in the shell, not in a file):

```bash
curl -s https://openrouter.ai/api/v1/chat/completions \
  -H "Authorization: Bearer $OPENROUTER_API_KEY" -H "Content-Type: application/json" \
  -d '{"model":"openrouter/free","max_tokens":200,"messages":[{"role":"user","content":"Fix the grammar: i has a pen"}]}'
```

## 2. GIF library (Giphy)

**What it does:** the "GIFs and memes" picker in chat (trending and search).

**Code**
- API: `apps/api/src/modules/chat/gifs.ts` (route `GET /v1/chat/gifs`, `toGifResult`), test `gifs.test.ts`
- Client: `packages/api-client/src/modules/chat-gifs.ts` (http and offline mock)
- Setup notes: `docs/12-deployment/gifs.md`

**Our endpoint** (signed in, any level)

`GET /api/v1/chat/gifs?q=<search>&offset=<n>` returns `{ items: GifResult[], nextOffset: number | null }`, 24 per page, rated PG-13. No `q` means trending. `GifResult` is `{ id, title, url, previewUrl, width, height }`. With no key: 503 with `details.notConfigured`.

**The Giphy call** (made by the Worker)
- `GET https://api.giphy.com/v1/gifs/trending` or `/v1/gifs/search`
- Query: `api_key`, `limit=24`, `offset`, `rating=pg-13`, `bundle=messaging_non_clips`, and `q` for search
- We use `images.downsized_medium` (or `original`) for `url` and `images.fixed_width_small` (or `fixed_width`) for `previewUrl`.

**Sending a GIF:** `POST /api/v1/conversations/:id/messages` with `gif: { id, title, url, previewUrl, width, height }`. The server only accepts addresses on `media*.giphy.com` and `i.giphy.com`.

**Set up**
1. Make an app (type API) at developers.giphy.com and copy the key.
2. From `apps/api`: `npx tsx scripts/backend-setup.ts wrangler secret put GIPHY_API_KEY --config wrangler.backend.jsonc`, then paste the key.
3. A new Giphy key is limited to about 100 requests an hour. Ask Giphy for production access once the team uses it daily.

**Quick test from a PC:**

```bash
curl -s "https://api.giphy.com/v1/gifs/trending?api_key=$GIPHY_API_KEY&limit=3&rating=pg-13" | head -c 600
```

## 3. Adding another service the same way

1. Keep the key a Worker secret; add its name to `Env` in `apps/api/src/env.ts` and `.env.example`.
2. Proxy it from the API so the browser never sees the key. Validate input with a Zod schema in `packages/validation`.
3. Return the "not set up" 503 with `details.notConfigured` when the key is missing, and hide the feature in the web app.
4. Add an offline mock in `packages/api-client`, tests in `apps/api/test`, and a line each in `docs/07-api`, `docs/12-deployment` and `CHANGELOG.md`.
