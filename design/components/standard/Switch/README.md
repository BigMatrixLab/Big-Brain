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
