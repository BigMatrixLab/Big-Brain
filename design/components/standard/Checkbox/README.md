# Checkbox

Turns an option on or off inside a form, or selects rows in a list.

## Look

Rounded 18px square that fills amber with a dark check. Indeterminate shows a dash. Choice cards add an icon and a description.

## UX rules

- Label states the "on" meaning ("Email me a copy"), never a negative.
- Changes apply on Save. For settings that apply at once, use a Switch.
- Use choice cards when each option needs a sentence of explanation.

## Accessibility

- Native checkbox; the whole label is clickable. Indeterminate sets `aria-checked="mixed"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
