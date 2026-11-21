# TextField

Single-line input with a visible label, optional icon, hint, and inline validation.

## Look

Standard v4: A soft filled well, 56px tall, with the label inside it above the value (D4.1). Empty and at rest, the label sits where the value goes; it moves up on focus. Focus turns the well white with the double focus ring. Errors draw a red edge and the line under the well says how to fix it. The counter is a small capsule inside the well; trailing actions (show password, clear) are round 32px buttons.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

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
