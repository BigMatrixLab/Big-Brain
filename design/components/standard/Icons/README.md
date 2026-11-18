# Icons

The Standard icon set: Lucide line icons, one meaning per icon, always with a label nearby.

## Look

Lucide (ISC licence), 24px grid drawn at 16px in UI and 18 to 24px in tiles, 1.75px stroke, round caps and joins. Colour follows the text (`currentColor`); tinted tiles use the module or state colour at 15%.

## UX rules

- Pair icons with words. Research by NN/g and UserTesting found people predict an icon's action far better with a label (88% vs 60%). Icon-only is allowed only for close, more, edit, delete, search, filter and settings, and then with a tooltip.
- One icon, one meaning, everywhere: clock is always "due", alarm clock is always "late".
- Same family, same stroke: no mixing filled and outline icons, no other sets, no Material icons.
- Status icons differ by shape, not only colour (check, clock, alert, cross) so the UI reads in greyscale.
- Never put text inside an icon. Emoji appear only in chat reactions.
- Use the names in this card in code (`lucide-react` or `lucide-static`, pinned version), so design and code match.

## Accessibility

- Decorative icons are `aria-hidden`. Icon-only controls carry an `aria-label` with the action, not the icon's name.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
