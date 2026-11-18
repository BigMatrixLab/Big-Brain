# Sidebar

Main navigation: every module with an icon and a label, plus a New button, search and the signed-in person.

## Look

Translucent, blurred sidebar, 232px. Active item: amber-soft pill with an amber icon. Counts in grey pills, unread in a red dot. Collapses to a 64px rail of icons with tooltips.

## UX rules

- Icons always sit next to their label (NN/g: labels must stay visible for navigation icons). The rail is an option people choose, not the default.
- Order by daily use: Dashboard, Projects, Chat, Log Book, then Finance, Documents, Meetings. Hide modules a person cannot open.
- A red dot means something waits for you; a number means how many. Never both on one item.
- The person's avatar at the bottom opens Profile, Theme, Sessions and Sign out.

## Accessibility

- `<nav aria-label="Main">`; the current page uses `aria-current="page"`. Rail items have `aria-label` and tooltips.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
