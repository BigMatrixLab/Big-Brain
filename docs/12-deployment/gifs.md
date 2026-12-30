# GIF library key

The GIF tab in chat uses KLIPY (decision 0025). Without a key the tab says "GIFs are not set up yet".

1. Make a free account at klipy.com/developers. In the Partner Panel open API Keys, create a platform (Web) and copy its key.
2. In the `Big-Brain` repository on GitHub, open Settings, Secrets and variables, Actions, New repository secret. Name it `KLIPY_API_KEY` and paste the key. Never commit it or paste it in chat.
3. Run the **Deploy** workflow (Actions, Deploy, Run workflow). It copies the key to the API Worker. Every push to `main` does the same.
4. A new key allows 100 requests an hour for everyone together. When it works, ask for Production access in the Partner Panel; that removes the limit.

In the Partner Panel you can also block words, for everyone or per country. Leave ads off.

To set the key from a computer instead, run this in `apps/api` and paste it when asked. If `KLIPY_API_KEY` also exists on GitHub, the next deploy overwrites it.

```sh
npx tsx scripts/backend-setup.ts wrangler secret put KLIPY_API_KEY --config wrangler.backend.jsonc
```
