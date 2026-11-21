# Radio

Pick exactly one option from two to five visible choices.

## Look

Standard v4: A 22px circle; chosen is ink with a white dot. Choice cards are white cards with the radio on the right; the chosen card gets an ink ring.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

## UX rules

- Always start with one option chosen when a safe default exists.
- Order options logically (frequency or size), not alphabetically.
- Over five options, use a Select.

## Accessibility

- Wrap the group in `<fieldset>` with a `<legend>`; arrow keys move the choice.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
