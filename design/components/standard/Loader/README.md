# Loader

Loading states matched to the wait: skeletons for content, a spinner in buttons, a bar with steps for long jobs.

## Look

Skeleton rows pulse softly in the shape of the content. Long jobs show a rounded progress bar, a step label and a Cancel button.

## UX rules

- Under 1 second: show nothing extra. 1 to 10 seconds: skeleton or spinner. Over 10 seconds: progress with an estimate and Cancel, and let people leave the page.
- Skeletons match the real layout so nothing jumps when data arrives.
- Never show "No results" while still loading.

## Accessibility

- Busy regions set `aria-busy="true"`; progress bars expose value and label.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
