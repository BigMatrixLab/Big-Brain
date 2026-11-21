# CodeInput

Six boxes for a 2FA or email code, filled by typing or pasting.

## Look

Standard v4: Six filled wells split three and three by a short dash (D4.6). The focused empty well shows a pulsing ink caret; filled wells turn white. Wrong code: red edges. Accepted: green edges.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

## UX rules

- Paste fills all boxes; typing moves on automatically; Backspace moves back.
- Submit automatically when the sixth digit arrives. Show a spinner, then success or the error.
- Wrong code: clear the boxes, keep focus in the first, say how many tries are left.
- Always offer the fallback ("Use an email code instead") and recovery codes.

## Accessibility

- One labelled group; `autocomplete="one-time-code"` on the first box so phones offer the SMS or app code.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
