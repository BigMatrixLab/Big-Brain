# Voice rooms: setting up Cloudflare Realtime

Voice rooms, DM calls, camera video and screen streaming run on Cloudflare Realtime SFU and Cloudflare TURN (decision 0016). Both are free up to 1,000 GB of outgoing media a month, then $0.05 per GB. Until the steps below are done, every room shows "Voice is not set up yet" and nothing tries to connect.

You need: access to the Cloudflare account that hosts Big Brain (account id `281309b986b5c6deebe5d81fbb069486`), and a terminal in `apps/api` signed in to Wrangler (`npx wrangler login`).

## 1. Create a Realtime SFU app

1. Open the Cloudflare dashboard and go to **Realtime** in the left menu (under **Media**; it may be listed as **Calls** on older dashboards), then **Serverless SFU**.
2. Select **Create**, name it `big-brain`, and confirm.
3. The app page shows two values:
   - **App ID**: a long hex string. This is **not** a secret.
   - **App Token** (also called the app secret or API token): shown once. Copy it now. This **is** a secret.

## 2. Create a TURN key

1. In **Realtime**, open **TURN Server** and select **Create**.
2. Name it `big-brain-turn` and confirm.
3. The key page shows:
   - **Turn Token ID** (the key id): a secret in our setup, keep it out of the repository.
   - **API Token**: shown once. Copy it now. This is a secret.

## 3. Store the secrets in the Worker

From `apps/api`, run each command and paste the value when asked. Never commit these values or put them in a file in the repository.

```sh
npx wrangler secret put REALTIME_APP_TOKEN
npx wrangler secret put TURN_KEY_ID
npx wrangler secret put TURN_KEY_API_TOKEN
```

If you keep production secrets in `apps/api/.prod.vars` (git-ignored), you can add the three lines there instead and run `npx tsx scripts/prod-setup.ts secrets`, which uploads them with the others.

| Name | Where it comes from | Secret |
| --- | --- | --- |
| `REALTIME_APP_ID` | Realtime app page, App ID | No (a deploy var) |
| `REALTIME_APP_TOKEN` | Realtime app page, App Token | Yes |
| `TURN_KEY_ID` | TURN key page, Turn Token ID | Yes |
| `TURN_KEY_API_TOKEN` | TURN key page, API Token | Yes |
| `VOICE_ENABLED` | `apps/api/deploy.config.json`, `voiceEnabled` | No (a deploy var) |

## 4. Turn voice on

Edit `apps/api/deploy.config.json` (the App ID is already filled in for the current app, `de4c6278eb9c926e64d54c89b6364296`):

```json
"voiceEnabled": true,
"realtimeAppId": "<the App ID from step 1>"
```

Then deploy as usual (`pnpm deploy:live` from the repository root). The deploy passes `VOICE_ENABLED=true` and `REALTIME_APP_ID` as Worker vars. The Durable Object classes (`VoiceRoom`, `VoiceLine`, `VoiceDirectory`) and the `voice_rooms` table are created by the normal deploy and migrations.

## 5. Check it works

1. Sign in, open a project channel in Chat and press **Join voice room** (the headphones button). The dock at the foot of the side panel should say **Connected** with a round-trip time.
2. On a second device or browser, sign in as someone else in the same project and join. Each should hear the other; the speaking ring moves when someone talks.
3. Press **Go live** and share a window; the other person sees a live card and can watch it in theater.
4. In **Settings, Voice and video**, test the microphone; the meter moves.

## Turning it off

Set `"voiceEnabled": false` and deploy. Rooms show "Voice is not set up yet" again; nothing else changes. To remove the secrets as well: `npx wrangler secret delete REALTIME_APP_TOKEN` (and the other two).

## Usage and cost

Realtime usage is under **Realtime, Analytics** in the dashboard. The expected daily roundup (4 people, 2 hours, screens shared) is about 265 GB a month, a quarter of the free allowance. Each extra 1,000 GB is $50.
