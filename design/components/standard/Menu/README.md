# Menu

A popover list of actions or choices, with icons, shortcuts and an optional search.

## Look

Rounded popover with a soft shadow. Each item: grey icon, label, optional description, shortcut keycap or chevron. Danger items sit last, in red, after a separator.

Standard v4: Glass panel at 18px radius. 34px rows (44px on touch) with a soft grey hover, never amber; group headings in small muted text; shortcuts in keycaps on the right; items that open another menu show a chevron (`submenu: true`), and the parent turns ink while open; the danger item is red in its own group. The account menu opens with a solid header card (avatar, name, email, level).

CSS: `packages/design-system/themes/standard/v4/overlays.css`. Approved mockup: `design/components/standard/_redesign/overlays-status.html`. FUI is unchanged.

## UX rules

- Group related items and separate groups with a line. Destructive items go last.
- Every item has an icon from the same set, or none do, so labels line up.
- Long lists (people, projects) get a search box at the top and keyboard filtering.
- Show the selected option with a check on the right.

## Accessibility

- `role="menu"` with `menuitem`, `menuitemcheckbox` or `menuitemradio`; arrow keys, Home, End and type-ahead work.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
