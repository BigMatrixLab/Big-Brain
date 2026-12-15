# 0021. Guest meetings: one room, joined with a link

- **Status:** Accepted, refines 0016
- **Date:** 2026-12-15

## Context

Staff need to meet clients and partners who have no Big Brain account. The voice plan listed "public or guest rooms" as out of scope and kept accounts invite-only. The need is narrow: one meeting at a time, shared as a link, with no access to anything else in the app.

## Decision

1. A staff member creates a guest meeting: a title, an optional start and end time, an optional password, "anyone with the link can join" or a waiting room, a size limit (default 10), guest chat on or off and "guests join muted". Every active account may host. The host and Superadmins manage it.
2. The meeting has its own room (id `gmt_...`, kind `guest`) on the same Durable Object and Realtime SFU as other rooms (decision 0016). Guests are never stored: no account, no row in D1. A guest exists as a name in the room while they are in it.
3. The link is `/join/?c=<code>`. The code is 24 random bytes (about 192 bits). The public page needs no sign-in; it shows the title, the host's first name and whether a password is needed.
4. A guest proves the password to the API and receives a signed token (HMAC with the auth secret, 8 hours) naming the meeting, the guest id and name, and whether the host admitted them. The token opens that one room only (`X-Guest-Token` header, `?guest=` on the socket). It is checked on every call, and the meeting is looked up each time, so ending it cuts guests off at once.
5. Passwords are kept encrypted (AES-GCM with the auth secret), not hashed, so the host can read the password again to share it. A guest's attempt is a constant-time comparison, cheap enough for the free plan's 10 ms CPU. Wrong guesses are limited per IP and meeting (8 in 10 minutes) and per meeting overall (40), using the same throttle table as sign-in.
6. With a waiting room, the guest gets a token that cannot yet use the room. The waiting list lives in the room's Durable Object; the host admits or denies each guest, and the guest's page polls every 3 seconds for the answer.
7. Time: guests may enter 10 minutes before the start. At the end time the room closes for everyone, with a warning 5 minutes before. With no times the meeting stays open until the host ends it. The link then says "This meeting has ended".
8. No recording, no transcripts and no join or leave history, as in 0016. The audit log records creating and ending a meeting and each admit or deny, and the existing moderation lines.

## Consequences

- Outside people get one room and nothing else. Chat, files and people lists stay behind sign-in.
- Join and info are public endpoints, so they count toward the Worker request limit and are rate limited. Turnstile can be added later if abuse appears.
- Guest tokens cannot be revoked one by one before they expire; ending the meeting or removing the person from the room is the control.
- Media for guests costs the same Realtime bandwidth as staff. The usage note in `docs/12-deployment/voice.md` covers it.
- Migration `0039_guest_meetings` adds the `guest_meetings` table.
