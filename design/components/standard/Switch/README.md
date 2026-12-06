# Switch

iOS-style on or off switch for settings that apply immediately.

## Look

Grey track, white knob, amber when on. Used inside setting rows: icon tile, title, one line of help, switch on the right.

## UX rules

- A switch changes something right now; never pair it with a Save button.
- Describe the setting, not the action ("Sounds", not "Turn on sounds").
- If turning it on needs more input, open a sheet first and only switch on when it is done (2FA).

## Accessibility

- `role="switch"` with `aria-checked`; the row label names it.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).

## Standard v4

- What changed: The track and thumb are redrawn with an edge ring and a hover edge; the label row keeps the same markup.
- Styled by: `packages/design-system/themes/standard/v4/forms.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: The row is at least 28px tall at 1440 and above; below 1440 the row it sits in carries the 44px target (see `leave.css` for Leave settings).
- The preview loads the v4 CSS, so it shows this look.
