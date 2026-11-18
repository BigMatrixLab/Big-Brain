# Composer

Message input with formatting, mentions, files, emoji, GIFs and sound effects, and a send button.

## Look

Rounded card input; amber ring on focus. A formatting row appears on focus. The bottom bar has attach, mention, emoji, GIF and sound buttons, a hint, and a round amber Send button that is disabled while empty.

## UX rules

- Enter sends, Shift+Enter adds a line; say so in the bar.
- Drafts are kept per channel when people switch away.
- Typing @ opens a people menu; typing : opens emoji search.
- Files show as removable chips above the text before sending.

## Accessibility

- The text area has a label naming the channel ("Message #lab-general"); every tool is a named icon button with a tooltip.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
