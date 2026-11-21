# SearchField

Search input with a magnifier, a clear button and a keyboard shortcut.

## Look

Standard v4: A white capsule with a hairline, 44px tall: magnifier, text, then the keycap or a round clear button. Focus adds the double ring.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

## UX rules

- Show the shortcut keycap while empty; swap it for a clear button once there is text.
- Search as people type after 250ms, and show a short spinner in the field while waiting.
- No results: say what was searched and offer a way forward (check spelling, clear filters). See EmptyState.

## Accessibility

- `role="search"` on the wrapper; the input has a visible or `aria-label` name.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
