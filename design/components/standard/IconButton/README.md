# IconButton

A button holding one icon, for toolbars, panel headers and row actions where space is tight.

## Look

Rounded square, ghost by default, grey icon that darkens on hover. Sizes 30 and 36px; 44px on touch screens.

## States

Default, hover, pressed, focus, toggled on (amber tint), disabled.

## UX rules

- Only for actions people already know by their icon in that spot: close, more, edit, delete, search, filter, settings.
- Every icon button has a tooltip with its name (and shortcut, if any) after a short hover.
- Group related icon buttons; keep at least 4px between them so each still has a 24px target.
- If the action is not obvious, use a Button with a label instead.

## Accessibility

- `aria-label` names the action ("Edit card", not "Pencil").
- Toggle buttons (mute, pin) use `aria-pressed`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).

## Standard v4

- What changed: Round icon button with the same edge and hover well as Button; the aria-label and tooltip rules are unchanged.
- Styled by: `packages/design-system/themes/standard/v4/forms.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: 44px by 44px below 1440 wide, the default size at 1440 and above.
- The preview loads the v4 CSS, so it shows this look.
