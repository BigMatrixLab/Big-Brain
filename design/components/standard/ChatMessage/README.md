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

## Standard v4

- What changed: Messages sit on the page with a soft hover wash (4% of the text colour), a tools menu on glass, and muted metadata (time, status, file size) raised to 4.5:1 contrast.
- Styled by: `packages/design-system/themes/standard/v4/chat.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: Message tools are 44px below 1440 wide.
- The preview loads the v4 CSS, so it shows this look.
