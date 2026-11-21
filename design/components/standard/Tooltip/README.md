# Tooltip

A short label that names an icon button or explains a truncated value, shown on hover or focus.

## Look

Inverted: dark on the light theme, light on the dark theme. Rounded, 12px text, with the keyboard shortcut in a keycap.

Standard v4: A small ink glass capsule (12px radius) with the shortcut in a translucent keycap.

CSS: `packages/design-system/themes/standard/v4/overlays.css`. Approved mockup: `design/components/standard/_redesign/overlays-status.html`. FUI is unchanged.

## UX rules

- Name the control in two to four words; add the shortcut when there is one.
- Never put essential information or actions only in a tooltip; touch screens cannot hover.
- Show after 500ms on hover, at once on keyboard focus; hide on Escape.

## Accessibility

- `role="tooltip"` linked with `aria-describedby`; icon buttons still carry their own `aria-label`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
