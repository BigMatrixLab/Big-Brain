# KanbanCard

A card on a board: labels, title, due date, checklist, comments, files and people at a glance.

## Look

White rounded card with a soft shadow on a grey lane. Thin colour labels on top, the title, then a meta row of icon plus number pairs. Due soon is indigo, overdue is red with words. Lifts and tilts 2 degrees while dragged.

## UX rules

- Show only what helps decide what to open: due, checklist progress, comments, files, assignees.
- Due dates say the state in words ("Overdue 2 days"), not only a colour.
- Cards can be moved with the keyboard (Space to pick up, arrows, Space to drop) and with a Move to menu, not only by dragging.

## Accessibility

- Each card is focusable; its accessible name is the title plus due state.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).

## Standard v4

- What changed: Cards lift with `--cl-shadow`, show a 0.5px edge on hover and the shared focus ring on keyboard focus. `fund-tracker.css` styles the same card on the fund board.
- Styled by: `packages/design-system/themes/standard/v4/cards.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: The whole card is the target and is well above 44px.
- The preview loads the v4 CSS, so it shows this look.
