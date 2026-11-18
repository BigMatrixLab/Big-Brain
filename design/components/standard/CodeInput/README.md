# CodeInput

Six boxes for a 2FA or email code, filled by typing or pasting.

## Look

Rounded boxes in two groups of three; filled boxes turn grey, the active one has the amber ring.

## UX rules

- Paste fills all boxes; typing moves on automatically; Backspace moves back.
- Submit automatically when the sixth digit arrives. Show a spinner, then success or the error.
- Wrong code: clear the boxes, keep focus in the first, say how many tries are left.
- Always offer the fallback ("Use an email code instead") and recovery codes.

## Accessibility

- One labelled group; `autocomplete="one-time-code"` on the first box so phones offer the SMS or app code.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
