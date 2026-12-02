# ChatMessage

One message in a channel or DM: author, role, time, text, files, reactions, thread and delivery state.

## Look

Rows with rounded hover. On hover or focus a floating toolbar offers React, Reply, Pin and More. Mentions are tinted amber. Your own messages show Sent, Seen, or a red Not sent with Retry.

## UX rules

- Hover actions are also in the More menu and reachable by keyboard; nothing lives only on hover.
- In project channels the More menu also offers "Create card" (the `onCreateCard` prop), which opens the card form filled from the message.
- On touch screens a tap on the message shows the toolbar; a tap elsewhere hides it.
- Group consecutive messages from one person within 5 minutes under one name.
- Failed messages stay in place with Retry and Delete, and keep their text.
- "Clear clutter" hides join notices and bot posts behind one line that can be expanded.

## Accessibility

- The message list is a `log` region; new messages are announced politely. Time has a full date in `datetime`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
