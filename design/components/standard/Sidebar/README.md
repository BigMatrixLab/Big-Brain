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

## Standard v4

- What changed: The Sidebar is now two parts: a dark ink rail (68px wide, 22px radius) and a glass context panel (232px) for the module's own list. On tablets the panel opens as an overlay.
- Styled by: `packages/design-system/themes/standard/v4/shell.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: Rail logo and avatar are 44px below 1440 wide; rail items follow the Button targets.
- The preview loads the v4 CSS, so it shows this look.
