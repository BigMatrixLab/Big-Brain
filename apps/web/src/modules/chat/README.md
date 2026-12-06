# chat

Chat (HANDOFF page 12): Slack-style channels, DMs, threads, reactions, pins, search and Clear clutter.

- Route: `/chat/?c=<conversation>&t=<thread root>&m=<message to jump to>` (`src/app/(app)/chat/page.tsx`).
- `pages/chat-page.tsx`: channel list beside the conversation; on phones they are separate screens. Alt+Up and Alt+Down switch conversations, Escape closes the thread.
- `components/conversation.tsx`: header (Join meeting on project channels, see `components/project-meeting-button.tsx` and `lib/meeting-target.ts`; members, pinned, mute, search, Clear clutter), the log with day lines, the "New messages" line, history on scroll up, Jump to latest, typing, live events from `api.chat.subscribe`, and sends that show Sending, then Sent or Not sent with Retry.
- `components/thread-pane.tsx`: replies, side pane on wide screens and full screen on phones. A failed reply keeps its text in the composer.
- `components/message-composer.tsx`: the `Composer` with @mentions of members, `:emoji` search, the emoji picker, file chips, per-conversation drafts, and Up arrow to edit your last message.
- `lib/chat-view.ts`: pure helpers (timeline, clutter lines, grouping, search highlight), tested in `chat-view.test.ts`.

Data comes only from `api.chat` (`packages/api-client/src/modules/chat.ts`), which enforces access like the real API: project channels for members plus Admins and Superadmins, private channels and DMs for their members only (Superadmins included).
