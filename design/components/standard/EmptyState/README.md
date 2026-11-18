# EmptyState

Explains why a space is empty and gives the next step: first use, no results, or nothing to do.

## Look

Centred icon in an amber-soft rounded tile, a title, one line of help, and one main action (plus an optional secondary).

## UX rules

- First use: say what goes here and offer the action that fills it ("Create your first board").
- No results: repeat the search, suggest a fix, and offer Clear filters. Never blame the person.
- All done: celebrate briefly and point to what is next.
- One illustration style only: a Lucide icon in a tile. No mascots or stock art.

## Accessibility

- The title is a heading; the action is a real button.
- Error states (could not load, with Retry) announce the title and the line of help with `role="alert"`. The icon and the Retry button stay outside the alert.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
