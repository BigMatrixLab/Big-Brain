# Menu

A popover list of actions or choices, with icons, shortcuts and an optional search.

## Look

Rounded popover with a soft shadow. Each item: grey icon, label, optional description, shortcut keycap or chevron. Danger items sit last, in red, after a separator.

## UX rules

- Group related items and separate groups with a line. Destructive items go last.
- Every item has an icon from the same set, or none do, so labels line up.
- Long lists (people, projects) get a search box at the top and keyboard filtering.
- Show the selected option with a check on the right.

## Accessibility

- `role="menu"` with `menuitem`, `menuitemcheckbox` or `menuitemradio`; arrow keys, Home, End and type-ahead work.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).

## Standard v4

- What changed: Menus are glass at 18px radius with an edge and lift; items, groups, search and the account menu (280px) follow the same glass.
- Styled by: `packages/design-system/themes/standard/v4/overlays.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: Items are 44px tall below 1440 wide.
- The preview loads the v4 CSS, so it shows this look.
