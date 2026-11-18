# Avatar

A person's photo or initials in a circle tinted with their role colour, with an optional presence dot.

## Look

Circle, 24, 32 or 48px. Initials in the role colour on a role tint. Presence: green online, indigo away, grey offline. Stacks overlap with a white ring and end in a "+3" counter.

## UX rules

- Always pair with the name somewhere nearby; the avatar alone does not identify.
- Presence is a dot plus words in the profile card ("Away since 10:12"), never colour alone.
- A stack shows at most four, then a count that opens the full list.

## Accessibility

- Decorative when the name is beside it (`aria-hidden`); otherwise `role="img"` with the name.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
