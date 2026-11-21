# Checkbox

Turns an option on or off inside a form, or selects rows in a list.

## Look

Standard v4: A 22px rounded box. Checked is the amber accent with a darker edge that keeps 3:1 against white (D4.3), and a dark tick. Choice cards are white cards with the box on the right; the chosen card gets an ink ring.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

## UX rules

- Label states the "on" meaning ("Email me a copy"), never a negative.
- Changes apply on Save. For settings that apply at once, use a Switch.
- Use choice cards when each option needs a sentence of explanation.

## Accessibility

- Native checkbox; the whole label is clickable. Indeterminate sets `aria-checked="mixed"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
