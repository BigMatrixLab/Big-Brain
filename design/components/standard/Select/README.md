# Select

Choose one option from a list of six or more; a native menu underneath.

## Look

Standard v4: The filled well with the label inside and a chevron on the right. Where the browser can draw the list (Chromium with `appearance: base-select`), the open list floats as glass with a soft highlight; other browsers keep their own list.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

## UX rules

- Under five options: use Radio or a SegmentedControl so every choice is visible.
- Over 15 options: use a searchable Menu (combobox) instead.
- Pre-select a sensible default when there is one; otherwise start with a prompt such as "Choose a budget head".

## Accessibility

- Every field has a visible `<label>`; placeholders are examples, never labels.
- Hints and errors are tied with `aria-describedby`; an invalid field sets `aria-invalid="true"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
