# Slider

Pick a value in a range where the exact number matters less than the feel, such as volume.

## Look

Thin rounded track, white round thumb with a soft shadow, icons at both ends and the value on the right.

## UX rules

- Put a meaningful icon at each end (quiet and loud).
- Show the current value; for exact numbers use a TextField instead.
- Apply live while dragging.

## Accessibility

- Native range input with `aria-valuetext` ("30 percent").

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
