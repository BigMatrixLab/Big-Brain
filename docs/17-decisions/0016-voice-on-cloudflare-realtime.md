# 0016. Voice, video and streaming on Cloudflare Realtime SFU

- **Status:** Accepted
- **Date:** 2026-11-21

## Context

The owner asked for Discord-style voice rooms with camera video and screen streaming ("Go live"), built properly and kept free (`docs/01-product/voice-and-video-plan.md`). Expected use is a daily roundup of about 4 people for 2 hours with screens shared the whole time. The app runs on Cloudflare's free plan: 10 ms CPU per Worker request, 50 subrequests, Durable Objects with hibernating WebSockets (decision 0006).

Options compared in the plan: Cloudflare Realtime SFU used directly, Cloudflare RealtimeKit (SDKs and a UI kit on the same SFU, billed per person-minute after its beta), and a self-hosted LiveKit server (needs a paid VM).

## Decision

- **Media runs on Cloudflare Realtime SFU, used directly** through its HTTPS API (`rtc.live.cloudflare.com/v1/apps/<app id>/sessions/new`, `tracks/new`, `renegotiate`, `tracks/update`, `tracks/close`), with **Cloudflare TURN** credentials (`turn/keys/<key id>/credentials/generate-ice-servers`, 10 minute lifetime) for strict networks. 1,000 GB of egress a month is free, then $0.05 per GB.
- The Worker only checks permissions and forwards session descriptions; media never passes through it. Every track call checks the session, room access and that the device and its Realtime session belong to the room; a device can pull only tracks published in the same room.
- **Live room state lives in a `VoiceRoom` Durable Object** per room (SQLite-backed, hibernating sockets): who is here on which devices, muted, deafened, camera, sharing, speaking (throttled to 4 changes a second), the two-device rule and DM ringing. A **`VoiceLine`** object per person carries DM rings to every open tab and the Do not disturb switch. A single **`VoiceDirectory`** object holds who is in each room for the chat list, so presence for 40 rooms costs one Durable Object request. Migration tags `v2` (VoiceRoom, VoiceLine) and `v3` (VoiceDirectory).
- **D1 keeps only room settings** (`voice_rooms`: on or off, voice or music mode, Admin-made lounges) and **audit lines** for moderation and room switches. Nothing else about calls is stored: no audio, video or screen content, no recording, no transcripts, no join and leave history. The only trace of a DM call is one quiet chat line, "Call, 12 minutes".
- **No end-to-end encryption.** Media is encrypted in transit (DTLS-SRTP) but the SFU can technically see it, matching chat's decision 0002.
- **Egress rules that keep it free:** cameras send simulcast layers (full, half, quarter) and viewers pull half size except the speaker in focus; each stream sends a full layer and a ~320px, 2 fps preview, and viewers get the preview for every live card and the full layer only for the stream in focus. A device whose sound moved to the person's other device pulls no audio.
- **Noise suppression is the browser's own filter** (getUserMedia `noiseSuppression`), with echo cancellation and automatic gain. An RNNoise AudioWorklet was considered; the maintained option (`@sapphi-red/web-noise-suppressor`) ships WebAssembly and worklet files that the static export would have to copy and serve, and its last release is from 2024. It can be added later behind the same switch.
- **Off until set up.** Voice works only when `VOICE_ENABLED` is `"true"` and the app id, app token, TURN key id and TURN key token are all set (`docs/12-deployment/voice.md`). Until then rooms say "Voice is not set up yet" (Superadmins see the setup guide's path) and nothing tries to connect.
- **Icons:** mic-off, video-off, headphones, headphone-off, screen-share, phone-off and a few more join the Lucide vocabulary in `packages/design-system/icons/icons.json` (addendum to decision 0009).

## Consequences

- Phase 1 to 4 of the plan run on the free plan: each join is one Worker request with three subrequests (Realtime session, TURN, room); each publish, pull or layer change is one request with one or two.
- Durable Object requests count against the free allowance: browsers ping every 15 seconds (answered by the runtime without waking the object), the room sweeps stale devices every 10 seconds while occupied, and the chat list polls presence once a minute while visible.
- Realtime egress above 1,000 GB a month costs money. The plan's estimate for the expected use is about 265 GB a month.
- iPhone home-screen apps lose the microphone when the screen locks; Safari shares no tab or system audio. Matching Discord there needs a native app.
- Changing the media layer later (RealtimeKit, LiveKit) replaces the Realtime client in `apps/api/src/modules/voice/realtime.ts` and the browser transport in `apps/web/src/modules/voice/lib/rtc-transport.ts`; the rooms, UI and permissions stay.
