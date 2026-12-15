# Voice rooms: setting up Cloudflare Realtime

Voice rooms, DM calls, camera video and screen streaming run on Cloudflare Realtime SFU and Cloudflare TURN (decision 0016). Both are free up to 1,000 GB of outgoing media a month, then $0.05 per GB. Until the steps below are done, every room shows "Voice is not set up yet" and nothing tries to connect.

You need: access to the backend Cloudflare account (account id `1586ed53b07c78692caec4edd230c906`, see `backend-account.md`), and a terminal in `apps/api` with `apps/api/.backend.vars` in place.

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
npx tsx scripts/backend-setup.ts wrangler secret put REALTIME_APP_TOKEN --config wrangler.backend.jsonc
npx tsx scripts/backend-setup.ts wrangler secret put TURN_KEY_ID --config wrangler.backend.jsonc
npx tsx scripts/backend-setup.ts wrangler secret put TURN_KEY_API_TOKEN --config wrangler.backend.jsonc
```

| Name | Where it comes from | Secret |
| --- | --- | --- |
| `REALTIME_APP_ID` | Realtime app page, App ID | No (a deploy var) |
| `REALTIME_APP_TOKEN` | Realtime app page, App Token | Yes |
| `TURN_KEY_ID` | TURN key page, Turn Token ID | Yes |
| `TURN_KEY_API_TOKEN` | TURN key page, API Token | Yes |
| `VOICE_ENABLED` | `apps/api/wrangler.backend.jsonc`, `vars` | No (a deploy var) |

## 4. Turn voice on

Edit `vars` in `apps/api/wrangler.backend.jsonc`:

```jsonc
"VOICE_ENABLED": "true",
"REALTIME_APP_ID": "<the App ID from step 1>"
```

Then merge the change into `main`; the Deploy workflow puts it live. The Durable Object classes (`VoiceRoom`, `VoiceLine`, `VoiceDirectory`) and the `voice_rooms` table are created by the normal deploy and migrations.

## 5. Check it works

1. Sign in, open a project channel in Chat and press **Join voice room** (the headphones button). The dock at the foot of the side panel should say **Connected** with a round-trip time.
2. On a second device or browser, sign in as someone else in the same project and join. Each should hear the other; the speaking ring moves when someone talks.
3. Press **Go live** and share a window; the other person sees a live card and can watch it in theater.
4. In **Settings, Voice and video**, test the microphone; the meter moves.

## Turning it off

Set `"VOICE_ENABLED": "false"` in `apps/api/wrangler.backend.jsonc` and merge into `main`. Rooms show "Voice is not set up yet" again; nothing else changes. To remove the secrets as well: `npx tsx scripts/backend-setup.ts wrangler secret delete REALTIME_APP_TOKEN --config wrangler.backend.jsonc` (and the other two).

## Guest meetings

Guest meetings (decision 0021) use the same Realtime and TURN setup, with no extra secrets. Two endpoints are public (`/api/v1/guest-meetings/info` and `/join`); they are rate limited, but they count toward the Worker's daily request limit. A guest hour on camera costs the same bandwidth as a staff hour (about 5 to 8 GB an hour for 6 people on camera), so keep an eye on the usage page below. If the public endpoints are abused, switch on Cloudflare Turnstile: create a widget in the Cloudflare dashboard, then set the Worker secret `TURNSTILE_SECRET` and the variable `TURNSTILE_SITE_KEY`. With both set, the join page shows the human check and `join` rejects a missing or failed token. Leave them unset to run without it. Migration `0040_guest_usage` must be applied; Superadmins then see this month's guest meetings, hours and an estimate of the video traffic on the Meetings page.

## Usage and cost

Realtime usage is under **Realtime, Analytics** in the dashboard. The expected daily roundup (4 people, 2 hours, screens shared) is about 265 GB a month, a quarter of the free allowance. Each extra 1,000 GB is $50.
