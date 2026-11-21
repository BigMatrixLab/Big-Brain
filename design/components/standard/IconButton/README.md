# IconButton

A button holding one icon, for toolbars, panel headers and row actions where space is tight.

## Look

Standard v4: Round. Ghost by default, white with a hairline as Secondary; a toggle that is on (`aria-pressed`) is an ink circle. 40px (small 32), 44px on touch screens.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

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
