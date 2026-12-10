# GIF library key

The GIF tab in chat uses Giphy through `GET /api/v1/chat/gifs`. Without a key the tab says "GIFs are not set up yet".

1. Make a free account at developers.giphy.com, create an app (type API) and copy its key.
2. From `apps/api`, store it as a Worker secret and paste the key when asked. Never commit it or paste it in chat.

```sh
npx tsx scripts/backend-setup.ts wrangler secret put GIPHY_API_KEY --config wrangler.backend.jsonc
```

A secret applies at once; no deploy is needed. A new Giphy key is rate limited (about 100 requests an hour); ask Giphy for production access once the team uses it daily.
