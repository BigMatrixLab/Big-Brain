# Slider

Pick a value in a range where the exact number matters less than the feel, such as volume.

## Look

Standard v4: A 6px track filled with the accent up to the value, a 24px white thumb, and the value in a small well on the right.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

## UX rules

- Put a meaningful icon at each end (quiet and loud).
- Show the current value; for exact numbers use a TextField instead.
- Apply live while dragging.

## Accessibility

- Native range input with `aria-valuetext` ("30 percent").

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
