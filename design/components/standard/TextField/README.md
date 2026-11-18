# TextField

Single-line input with a visible label, optional icon, hint, and inline validation.

## Look

White field, grey border, 10px radius, 38px tall. Leading icon in grey; trailing action (clear, show password) as a small icon button. Focus: amber border and ring. Error: red border plus an icon and message. Success: green border plus a check.

## States

Empty, filled, focus, error, success, disabled, read-only.

## UX rules

- Label above the field, always visible. Mark the rare optional field "(optional)" instead of starring required ones.
- Validate when the person leaves the field, never while they are still typing the first time, and never before they start (NN/g: avoid premature errors).
- After an error, re-check on every keystroke so the message clears the moment it is fixed.
- Error text says how to fix it, in plain words: "Enter an email ending in @big-matrix.com", not "Invalid input".
- Show success only where it reassures (a username that is free, a code that matched).
- Use the right input type and autocomplete (`email`, `tel`, `current-password`) so phones show the right keyboard.

## Accessibility

- Every field has a visible `<label>`; placeholders are examples, never labels.
- Hints and errors are tied with `aria-describedby`; an invalid field sets `aria-invalid="true"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
