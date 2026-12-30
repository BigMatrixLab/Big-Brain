# ChatMessage

One message in a channel or DM: author, role, time, text, files, reactions, thread and delivery state.

## Look

Rows with rounded hover. On hover or focus a floating toolbar offers React, Reply, Reply in thread, Pin and More. On touch screens, swiping a message left replies to it. A reply shows the message it answers above its text as a tinted block with an accent bar. Mentions are tinted amber. Every message is left-aligned, including your own (same avatar, name and layout as everyone else's). The sender name is in the role colour, mixed toward the text colour so it stays readable in light, dark and FUI, with the role badge as text beside it. Your own messages differ only in what they offer and show: Edit and Delete in the More menu, and Sent or a red Not sent with Retry.

Read receipts (`SeenBy`) sit under a message, at the end of the row: a small round photo (24px, round in FUI too, overlapping) for each person whose last read message it is, at most 4 and then a "+3" circle. Under a secret message, people who cannot see it come after the readers, faded, and are listed under "Cannot see this message". Receipts replace "Sent" once someone has read it.

## UX rules

- Hover actions are also in the More menu and reachable by keyboard; nothing lives only on hover.
- In project channels the More menu also offers "Create card" (the `onCreateCard` prop), which opens the card form filled from the message.
- On touch screens a tap on the message shows the toolbar; a tap elsewhere hides it.
- Group consecutive messages from one person within 5 minutes under one name.
- Pressing the read receipts opens the full list of people.
- Failed messages stay in place with Retry and Delete, and keep their text.
- "Clear clutter" hides join notices and bot posts behind one line that can be expanded.

## Accessibility

- The message list is a `log` region; new messages are announced politely. Time has a full date in `datetime`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
