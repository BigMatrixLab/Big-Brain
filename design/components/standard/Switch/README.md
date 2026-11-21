# Switch

iOS-style on or off switch for settings that apply immediately.

## Look

Standard v4: 46 by 28 track, amber when on with a white thumb that carries a dark tick (D4.4); grey when off. 52 by 32 on touch screens. Setting rows are 64px with a monochrome icon tile.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

## UX rules

- A switch changes something right now; never pair it with a Save button.
- Describe the setting, not the action ("Sounds", not "Turn on sounds").
- If turning it on needs more input, open a sheet first and only switch on when it is done (2FA).

## Accessibility

- `role="switch"` with `aria-checked`; the row label names it.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
