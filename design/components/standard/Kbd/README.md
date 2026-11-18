# Kbd

A keycap showing a keyboard shortcut in menus, tooltips and help.

## Look

White keycap with a hairline and a 1px bottom shadow. Modifier keys use symbols on Mac and words elsewhere.

## UX rules

- Show shortcuts where people already look: menus and tooltips. A full list opens with `?`.
- Single keys for frequent actions (N new card, / search, E edit).

## Accessibility

- Wrap in `<kbd>`; screen readers read the key names.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
