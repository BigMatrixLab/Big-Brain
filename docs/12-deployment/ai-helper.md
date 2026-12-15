# Writing helper (OpenRouter)

A sparkles button in the card description box and under the chat message box fixes grammar or polishes the wording of the text in the box, then offers Undo. It calls OpenRouter's free models from the API Worker. The browser never sees the key.

## Set up

1. Make an account at openrouter.ai and create an API key.
2. From `apps/api`, store it as a Worker secret and paste the key when asked. Never commit it or paste it in chat.

```sh
npx tsx scripts/backend-setup.ts wrangler secret put OPENROUTER_API_KEY --config wrangler.backend.jsonc
```

A secret applies at once; no deploy is needed. Until it is set the button is hidden and `POST /api/v1/ai/improve` answers 503 with `details.notConfigured`.

## Models

The Worker tries these free models in order and moves on when one is rate limited, fails, times out (60 seconds, 90 seconds for all models together) or answers with nothing:

1. `openrouter/free`
2. `nvidia/nemotron-3.5-lightning:free`
3. `google/gemma-4-31b-it:free`
4. `google/gemma-4-26b-a4b-it:free`

To change the list, set the plain variable `AI_MODELS` to a comma separated list of OpenRouter model ids. Free models change often; check openrouter.ai/models and filter by free.

## Limits and privacy

- Each person may make 40 calls an hour (counted in `login_throttle` under `ai:<userId>`); the text limit is 4,000 characters.
- One call is one subrequest per model tried, at most four, and no work is done in the Worker, so it fits the free plan.
- The text is sent to OpenRouter and the model provider. Free models may keep prompts and use them for training, so the menu says "Your text is sent to an AI service". The helper is off for `/secret` messages. The Worker never logs the text.

## Where it appears

- The sparkles button under the chat box and in the card description runs one polish pass (grammar plus wording) and offers Undo.
- In chat, typing `/improve your message` fixes and polishes the text, then sends it. If the helper fails, the message is sent as written. Secret messages are never sent to the helper.
