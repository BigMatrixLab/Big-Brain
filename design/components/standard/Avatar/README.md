# Avatar

A person's photo or initials in a circle tinted with their role colour, with an optional presence dot.

## Look

Circle, 24, 32 or 48px. Initials in the role colour on a role tint. Presence: green online, indigo away, grey offline. Stacks overlap with a white ring and end in a "+3" counter.

Standard v4: Monochrome initials on a soft grey circle (D5.6); the role colour stays on the role badge. Presence: a green dot, an amber ring (away) or a grey ring (offline). Stacks overlap by 5px and end in an ink "+N" capsule.

CSS: `packages/design-system/themes/standard/v4/overlays.css`. Approved mockup: `design/components/standard/_redesign/overlays-status.html`. FUI is unchanged.

## UX rules

- Always pair with the name somewhere nearby; the avatar alone does not identify.
- Presence is a dot plus words in the profile card ("Away since 10:12"), never colour alone.
- A stack shows at most four, then a count that opens the full list.

## Accessibility

- Decorative when the name is beside it (`aria-hidden`); otherwise `role="img"` with the name.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
