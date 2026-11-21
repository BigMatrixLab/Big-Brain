# TextArea

Multi-line input for notes, descriptions and Log Book lines.

## Look

Standard v4: The same filled well as TextField, label inside at the top; the counter sits in a small capsule on the label row and turns red past the limit.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

## UX rules

- Show a counter only when there is a limit; turn it indigo at 90% and red past the limit, and say how many characters to remove.
- Auto-save drafts and say so ("Saved 10:41") so nothing is lost on a dropped connection.
- Support Markdown-light shortcuts only where the output renders them (Chat, card descriptions).

## Accessibility

- Every field has a visible `<label>`; placeholders are examples, never labels.
- Hints and errors are tied with `aria-describedby`; an invalid field sets `aria-invalid="true"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
