# Voice, video and screen sharing: plan

Status: built (voice channels, DM calls, video, Go live). Written 2026-11-21; see "Update 2026-12-08" below for how it works now.

This plan adds live voice rooms, video and screen sharing to Big Brain, with the feel of Discord voice channels: drop in, talk, share, drop out. It is built in Big Brain's own design (both themes), not as a copy of Discord's look or name.

The feature plan currently lists "Voice and video calls" as out of scope and says chat has "No voice or video calls". Approving this plan changes both lines (see "Docs to update").

## Update 2026-12-08: voice channels in Chat categories
- Text channels no longer have rooms. Voice happens in **voice channels** (made by Admins and Superadmins, one per project to start with) and in DM calls.
- Chat's sidebar is Discord style: **categories** hold text and voice channels together. Every channel has an automatic category: Information (read-only channels such as #announcements), one per project, Channels (everyone), Company and Lab. Admins and Superadmins add their own categories, rename, reorder and delete them, and move channels between them (drag, or the channel's Arrange menu). Deleting a category deletes no channel: its channels go back to their own categories. Members see the result and cannot change it.
- Each person can collapse categories; the choice is kept in their browser. A collapsed category still shows the open channel, unread ones and the voice channel you are in.
- Opening a voice channel shows who is inside and a Join button; nobody joins by clicking a row.
- Only Admins and Superadmins create channels and categories.
- Each voice channel has a **chat beside the call** (over it on phones and tablets). Only people in the call read and post. It lives in the room's VoiceRoom Durable Object (storage key `chat`, the newest 200 messages, one message per device every half second, 500 characters each) and is deleted when the call ends, that is when the last device leaves. It is never written to D1, the audit log or anywhere else. DM calls have no separate chat: the DM is the conversation.
- Code: `packages/shared/src/chat-categories.ts` (the automatic rules), `apps/api/src/modules/chat/categories.ts` (routes), migration `0018_chat_categories.sql`.

## Update 2026-12-08: phase 3
- **Live presence.** The chat list opens one presence socket (`/ws/voice/presence`) on the VoiceDirectory Durable Object. The Worker passes in the voice channels and DM calls the person may see when the socket opens; every join, leave, mute, camera, live and speaking change for those rooms is pushed at once. Speaking is forwarded by the room at most every 0.7 seconds and never stored. The voice channel list itself (names, meetings) is checked once a minute.
- **Meetings in voice channels.** A meeting whose link is a Big Brain room (`/voice/?room=lng_...`) is held in that voice channel. The channel row shows its start time (or "Meeting now") from 12 hours before until it ends, for people invited to it (and Admins); the room's head links to it. When it starts, everyone invited gets "<title> is starting now" (push, same preference as "Meeting starting soon") linking straight to the voice channel. Sent once by the 5-minute job.
- **Stage and raised hands.** In a voice channel anyone in the call can raise a hand. Admins, Superadmins and the project's lead can start a stage: only speakers may unmute (enforced by the room, not just the buttons), everyone else is muted and listens. Moderators let people speak, send them back to the audience, lower hands, and end the stage. Stage changes are in the audit log. The stage and hands end with the call.

## Owner input (2026-11-21)

- Build it properly as a full Discord-style voice experience, not the fastest version. Speed of delivery is not a goal.
- It must stay free.
- Expected use: a daily roundup of about 4 people for 2 hours (8 person-hours a day), with screen sharing the whole time.

## 1. Summary

- Media runs on **Cloudflare Realtime SFU** (a selective forwarding unit: each person sends their audio and video once, Cloudflare forwards it to everyone else). The Worker only issues sessions and checks permissions, so the 10 ms CPU limit is not a problem.
- Who is in a room, who is muted and who is sharing lives in a new Durable Object, **VoiceRoom**, one per room, the same pattern as chat's `Conversation`.
- Cost: Realtime gives 1,000 GB of outgoing media free each month, then $0.05 per GB. A team of a few dozen people fits inside the free tier for voice and moderate video.
- Size: about 20 working days in 5 phases. Voice alone (phase 1) is about one week.
- Your expected use (4 people, 2 hours a day, screens shared throughout) comes to about 265 GB a month, a quarter of the free allowance.

## 2. Scope

**Version 1**

- Voice rooms attached to chat: every general channel and project channel can have a voice room; you join with one click and stay connected while you move around the app.
- Calls in direct messages (one to one and small groups), started from the DM.
- Clear audio: noise removal, echo cancellation, push to talk, mute, deafen, volume per person.
- Camera video with automatic quality per viewer.
- Screen streaming the Discord way ("Go live"): anyone can stream a screen, window or tab with its audio where the browser allows it, up to 1080p. Streams show as live cards in the room; you choose which to watch, several at once if you like, and can pop one out.
- Standalone voice rooms ("lounges", for example "Lab lounge") created by Admins, alongside rooms on chat channels and DMs.
- One person in the same room from several devices at once.
- Admin moderation: mute someone for the room, move them, disconnect them.
- An online meeting in Meetings can use a Big Brain room instead of an outside link.
- Discord-style details: join and leave sounds, a speaking ring, user status (online, idle, do not disturb), keyboard shortcuts for mute, deafen and push to talk, input sensitivity with a live meter, stream quality picker, stream preview thumbnails, soundboard (short sounds anyone in the room can play, off per person with Clear Clutter).

**Later**

- Stage mode (a few speakers, many listeners) and hand raising.
- Background blur and virtual backgrounds.
- Native mobile apps (only needed if background audio on iPhone becomes essential, see Limits).

**Not planned**

- Recording of calls, meetings or streams, and transcripts (owner: not needed).
- Join and leave history (owner: not needed).
- End-to-end encryption of calls (media is encrypted in transit with DTLS-SRTP, the WebRTC standard, but Cloudflare's SFU can technically see it; this matches chat's "encrypted, not end-to-end" decision 0002).
- Public rooms. Accounts stay invite-only. Guests can join one meeting through a link a staff member made (decision 0021, "Guest meetings" in the feature plan); they get no account.

## 3. Product rules

- **Where rooms live:** a voice room belongs to a chat conversation. Project channel rooms follow project membership; general channel rooms follow the channel (public or private). DM calls include only the DM's members.
- **Who can open a room:** anyone who can post in the conversation can join its room. Admins and Superadmins can switch a channel's voice room on or off. Project rooms are on by default.
- **Who can moderate:** Admins and Superadmins anywhere; project leads in their project room. Moderators can mute someone for the room, stop their screen share, move them to another meeting room, or remove them. In a DM call, a Superadmin who is in the call can mute, stop a share and remove (owner decision 2026-12-09); nobody moves people out of a DM call.
- **Superadmins and private talk:** chat's rule carries over. A Superadmin cannot join a private channel's room or a DM call they are not part of.
- **Presence:** the chat list shows who is in each room (avatars and a count) without joining. Joining or leaving posts nothing in the channel (no noise); an ended DM call leaves one quiet line, "Call, 12 minutes".
- **Ringing:** a DM call rings the other person's devices (in-app sheet and a Web Push notification). Rooms in channels never ring.
- **Late joiners:** nothing to catch up on; rooms have no history.
- **Nothing is stored:** no audio, video or screen content, and no join and leave history. Who is in a room exists only while the room is live, in the VoiceRoom Durable Object, and is gone when the room empties. The only rows written are the room settings and the audit lines for moderation (required by the audit rule for sensitive actions).

## 4. Architecture

### Options compared

| | Cloudflare Realtime SFU, direct (recommended) | Cloudflare RealtimeKit | Self-hosted LiveKit |
|---|---|---|---|
| What it is | Raw SFU API; we write the client and room logic | SDKs and UI kit on the same SFU | Open-source SFU on our own server |
| Cost | 1,000 GB egress free a month, then $0.05/GB | Free in beta; then $0.002 per person-minute with video, $0.0005 audio-only | Server costs money (not on the free plan) |
| Fits our stack | Yes: Worker + Durable Object, no extra service | Yes | No: needs a VM |
| Design control | Full, both themes | Partial: their UI kit has its own look | Full |
| Work for us | Most | Least | Middle, plus operations |
| Recording | Not built in | Paid exports | Built in |

Chosen: **Realtime SFU direct** (owner: proper build, must be free). It keeps the app on the free plan, gives full control of the look in both themes, and has no per-minute charge. RealtimeKit is ruled out because it bills per person-minute after its beta.

### How a join works

1. The browser asks the API: `POST /api/v1/voice/rooms/:roomId/join` with its device id.
2. The Worker checks the session, permission level and conversation membership, then asks the VoiceRoom Durable Object to admit the device.
3. The Worker creates a Realtime session (one call to Cloudflare's Realtime API) and returns the session id plus a short-lived token for the room's WebSocket.
4. The browser opens the WebSocket to VoiceRoom (hibernating, like chat) and sets up a WebRTC connection to Cloudflare.
5. The browser publishes its microphone track (and later camera or screen). The Worker tells Realtime to pull the tracks this person should receive. Each publish or pull is one Worker request with one or two subrequests to Realtime.
6. VoiceRoom broadcasts room state to everyone in it: who is here, which device, muted, deafened, camera on, sharing, speaking.
7. On leave, close or a missed heartbeat (30 seconds), VoiceRoom removes the device, and tells the others. Nothing is written to D1.

Media never passes through the Worker. Speaking indicators are measured in each browser from audio levels and sent to VoiceRoom at most 4 times a second, only when they change.

### TURN

Some office and mobile networks block direct WebRTC. Cloudflare TURN (same free 1,000 GB pool) relays over port 443 when needed. The API returns short-lived TURN credentials with each join.

### Pieces to build

- `apps/api/src/durable/voice-room.ts`: the VoiceRoom Durable Object (SQLite-backed, hibernating WebSockets). New binding `VOICE_ROOMS`, new migration tag `v2`.
- `apps/api/src/modules/voice/`: routes, service, Realtime API client, permission checks.
- `packages/validation`: Zod schemas for join, publish, pull, moderation and room events.
- `packages/api-client`: `voice.*` calls, the room socket, and a mock for tests and local work without media.
- `apps/web/src/modules/voice/`: the client (see section 6).
- Secrets: `REALTIME_APP_ID`, `REALTIME_APP_TOKEN`, `TURN_KEY_ID`, `TURN_KEY_TOKEN` (Worker secrets, names in `.env.example`).

## 5. Audio, video and screen quality

**Voice**

- Opus at 48 kHz. Voice mode: 64 kbps mono with forward error correction and discontinuous transmission (silence costs almost nothing). Music mode, per room: 128 kbps stereo, with echo cancellation and noise removal off.
- Browser echo cancellation and automatic gain on by default.
- Noise removal: a "Noise suppression" switch using RNNoise (open source, runs in the browser through WebAssembly in an AudioWorklet), stronger than the browser's own filter. Discord uses Krisp, which is paid and licensed; RNNoise is the free equivalent.
- Push to talk (a key on desktop, a hold button on phones) or voice activity with a sensitivity slider and a live meter.
- Per-person volume from 0 to 200%, remembered per person on that device.
- A microphone and speaker test in settings, with the device pickers.

**Video**

- Simulcast: each camera sends 180p, 360p and 720p layers. Each viewer pulls the layer its tile size and connection need, and pulls nothing for tiles that are off screen.
- Grid up to 9 tiles, then speaker view with a strip. Over about 25 cameras, only the active speakers are pulled.

**Screen streaming**

- Two modes: "Text and detail" (1080p at up to 15 fps, sharp text) and "Motion" (720p at 30 to 60 fps, smoother), set with the track's content hint.
- Each stream is sent in two layers: full quality and a small preview (about 320px, 2 fps). Viewers get the preview for every live card and the full layer only for the streams they choose to watch, and only for the one in focus when several are open. This is what keeps four people streaming all day inside the free tier (section 12).
- Tab or system audio is shared where Chrome and Edge allow it. Safari shares no tab or system audio.
- Viewers can pop a share out into its own window (picture in picture) and keep working in the app.

**Network**

- Bandwidth estimation adapts layers automatically. When the connection drops, the room reconnects on its own, shows "Reconnecting" and keeps the person's place.
- A small connection panel (round-trip time, packet loss, bitrate) for troubleshooting.

## 6. Experience and screens

- **Chat list:** each conversation with a room shows a speaker icon and the avatars of who is inside. One click joins.
- **Voice dock:** while connected, a dock stays at the bottom of the sidebar panel (or above the tab bar on phones) on every page: room name, connection quality, mute, deafen, camera, share, leave. Leaving a page never drops the call.
- **Room stage:** opening the room shows the grid, a focused share view with a strip of people, and a side list of who is here with their devices. Speaking shows as a ring.
- **DM calls:** a call button in the DM header; an incoming call sheet with Accept and Decline (verb plus noun copy), plus a push notification.
- **Settings > Voice and video:** devices, test, push to talk key, noise suppression, default camera off or on, "Join muted".
- **Both themes:** Standard uses the new redesign (glass dock, ink controls); FUI gets its own HUD version through the shared `bb-` classes, as every other screen.
- **Accessibility:** every control reachable by keyboard and named; speaking is shown by a ring and a "Speaking" label for screen readers; captions are a later idea (needs transcription).

## 7. Several devices for one person

- Each device joins as its own session, labelled from the browser and platform ("Tanvir, laptop" or "Tanvir, phone"). The room lists one person with a device count.
- No device limit.
- Opening a room you are already in on another device shows a notice before joining: "You're already in this room on your phone. If you join here, your phone stays in the room with its sound and microphone muted." with one button, "Join here" (owner decision 2026-11-21). There is no "Move call here" and no echo warning.
- After "Join here", the other device stays joined and keeps showing everything (people, streams, chat); only its audio is muted, microphone and sound output, unless it was already muted. It shows "Sound is on your laptop now" with "Unmute here", which mutes the newest device the same way.
- The audio-muted device does not pull audio tracks, so it adds only the video and stream egress it watches.
- Leaving on one device leaves only that device; "Leave on all devices" is in the menu.

## 8. Data model (D1)

- `voice_rooms`: id, conversation_id, enabled, mode (`voice` or `music`), created_by, created_at, deleted_at, deleted_by. One per conversation at most.
- `audit_log` rows for moderation (room mute, move, disconnect) and for switching a room on or off.
- Live state (who is speaking, muted, sharing) lives only in the VoiceRoom Durable Object, not in D1.

All timestamps in UTC; nothing is hard-deleted (rooms are switched off and soft-deleted).

## 9. API (all under `/api/v1/voice`)

- `GET /rooms?conversationIds=` : who is in each room (for the chat list).
- `POST /rooms/:id/join` : admit a device, create the Realtime session, return session, socket token and TURN credentials.
- `POST /rooms/:id/tracks/publish` and `/tracks/pull` : forward track negotiation to Realtime.
- `POST /rooms/:id/leave`
- `POST /rooms/:id/moderation` : mute, move or disconnect a person (Admin, Superadmin, project lead), audited.
- `PATCH /rooms/:id` : switch on or off, change mode (Admin, Superadmin).
- `POST /calls` : start a DM call (rings the others), `POST /calls/:id/answer` and `/decline`.
- WebSocket `/rooms/:id/socket` : room events in both directions (state, speaking, hand-off between devices).

Each handler stays within 50 D1 queries and 50 subrequests; most use one or two of each.

## 10. Security and privacy

- Every request checks session, permission level and conversation membership on the server; joining is refused for anyone outside the conversation, Superadmins included for private rooms and DMs.
- Socket tokens and TURN credentials are short-lived (10 minutes) and bound to one person, device and room.
- Moderation actions and room switches write to the audit log in the same `db.batch()` as the change.
- Nothing about a call is stored: no media and no join or leave history.
- The app asks for microphone and camera only when someone joins, never on page load.

## 11. Limits to know

- **iPhone home-screen app:** iOS stops the microphone when the app goes to the background or the screen locks. Calls on an iPhone work while the app is open. Matching Discord here needs a native app.
- **Safari:** no tab or system audio when sharing a screen.
- **Large rooms:** the SFU scales, but laptops struggle past about 25 live videos, so large rooms switch to speaker view.
- **Cost above the free tier:** heavy daily video by many people can pass 1,000 GB a month; at $0.05 per GB, each extra 1,000 GB is $50. A usage line on the Superadmin dashboard shows the month so far.
- **Free plan:** Durable Object requests and duration count against the free allowance; heartbeats every 15 seconds per device, hibernation between messages.

## 12. Cost estimate

**Your expected use: 4 people, 2 hours a day, all streaming their screens the whole time**

| How streams are watched | Each person receives | Per day (4 people) | Per month (30 days) | Cost |
|---|---|---|---|---|
| As planned: full quality for the stream in focus, previews for the others | about 2.4 Mbps | about 9 GB | about 265 GB | Free (26% of the allowance) |
| Worst case: everyone watches all three other streams in full at 3 Mbps | about 9.2 Mbps | about 33 GB | about 990 GB | At the limit; the focus rule above prevents this |

Includes voice (48 kbps per person heard). Even with a few extra calls and cameras on top, the month stays well under 1,000 GB.

**Other examples**

| Use | Monthly egress | Cost |
|---|---|---|
| Voice only: 10 people in rooms 8 hours a day, 22 days | about 340 GB | Free |
| Plus a daily 1-hour video meeting for 8 people | about +250 GB | Free |
| Plus 2 hours of screen sharing a day watched by 6 | about +200 GB | Free |
| Heavy: 25 people on video several hours a day | 1.5 to 3 TB | about $25 to $100 |

Figures assume 48 kbps per received voice stream, 1 to 1.5 Mbps per received 720p video and 2 Mbps per received screen share.

## 13. Testing

- Unit tests (Vitest) for VoiceRoom state: join, leave, timeout, device hand-off, moderation, speaking throttling.
- API tests in the Workers runtime with the Realtime API mocked: permission tests for Member, Admin, Superadmin and a member outside the conversation, for every endpoint, as the testing rules require.
- End-to-end (Playwright, Chromium with fake camera and microphone): two browsers join a room, hear each other (audio level above zero), share a screen, leave; DM call ring and answer; reconnect after the network drops.
- Manual checks on real devices: laptop plus phone in one room, a weak mobile network, a strict office network (TURN), Safari on iPhone and Mac.
- A soak test: a room left open for 8 hours to catch leaks.

## 14. Phases

| Phase | What ships | Estimate |
|---|---|---|
| 0. Spike | Realtime account set up; two browsers talk through the SFU from a test page; egress measured | 1 day |
| 1. Voice rooms | Rooms on channels, join and leave, dock, mute, deafen, push to talk, speaking, volume, noise suppression, reconnect, presence in the chat list | 5 days |
| 2. Video and streaming | Camera with simulcast, grid and speaker view, Go live with both modes, preview layer, watch on demand, several streams at once, picture in picture | 5 days |
| 3. Calls, lounges and devices | DM calls with ringing and push, standalone lounges, several devices per person with the join-here notice, moderation, meeting rooms | 4 days |
| 4. Discord details and finish | Join and leave sounds, soundboard, status, shortcuts, music mode, connection panel, usage line on the dashboard, FUI version, docs, full test pass | 5 days |

Total: about 20 working days. Each phase ships on its own behind a Superadmin switch ("Voice rooms: on for everyone / Superadmins only / off").

## Approved design

The screens are approved in `design/components/standard/_redesign/voice.html` (decisions V1 to V8 in `design/components/standard/_redesign/DECISIONS.md`, 2026-11-21): theater watching view, auto-hiding controls, a right-edge fan of person cards, the meeting layout for camera calls, the owner's person card style.

## 15. Docs to update when approved

- `docs/01-product/feature-plan.md`: remove "No voice or video calls" and "Voice and video calls" from Out of Scope; add a Voice section with the rules above.
- `docs/17-decisions/0015-voice-on-cloudflare-realtime.md`: the SFU choice, nothing stored about calls, no recording, no end-to-end encryption.
- `docs/05-architecture`, `docs/07-api`, `docs/08-database`, `docs/09-security`: the new Durable Object, endpoints, tables and rules.
- `CHANGELOG.md` per phase.

## 16. Decisions (all made 2026-11-21)

1. ~~Media layer~~ Decided: Realtime SFU direct, free.
2. ~~Standalone lounges~~ Decided: yes, created by Admins, as part of a full Discord-style build.
3. ~~Who moderates~~ Decided: Admins and Superadmins, plus project leads in their own project room.
4. ~~Ringing~~ Decided: DM calls ring every device of the person called by push notification, with a "Do not disturb" switch.
5. ~~Join defaults~~ Decided: microphone on, camera off, with a "Join muted" setting.
6. ~~Session metadata~~ Decided: not kept. No join and leave history, no recording.
7. ~~Order~~ Decided: finish the Standard redesign first, then voice.
