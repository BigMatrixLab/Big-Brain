# LogEntry

This week's log: short bullet lines, auto-saved, then submitted once.

## Look

Card with a week header and status tag, round amber bullets, an Add line row, a Saved indicator and one Solid Submit button.

## UX rules

- Lines are short and start with a verb. Three is enough; there is no minimum length.
- Drafts save as people type and say so ("Saved 10:41").
- Submit asks nothing; people can edit until Thursday 23:59. After that, edits show as Late.
- Empty week: an EmptyState with "Write this week's log".

## Accessibility

- Each line is an editable list item; Enter adds a line, Backspace on an empty line removes it.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).

## Standard v4

- What changed: Each line is a numbered row (mono counter, 22px) with a hairline separator; Add a line and the textarea keep their height.
- Styled by: `packages/design-system/themes/standard/v4/cards.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: Lines and Add a line are 44px below 1440 wide (textarea padding with a matching negative margin), 24px at 1440 and above.
- The preview loads the v4 CSS, so it shows this look.
