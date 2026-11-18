# SegmentedControl

Switches between two to five views of the same content, such as Board, List and Calendar.

## Look

iOS-style: a grey track with the chosen option on a raised white pill. Options may carry an icon before the word.

## UX rules

- Use for views or filters of one thing, never for actions or navigation between pages.
- Two to five options with short, parallel labels. Icons help scanning; keep the words.
- The choice applies at once; no Save button.

## Accessibility

- `role="radiogroup"` with `aria-checked`, or buttons with `aria-pressed`. Arrow keys move between options.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
