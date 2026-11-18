# SearchField

Search input with a magnifier, a clear button and a keyboard shortcut.

## Look

Filled grey field with no border until focus, like the macOS toolbar search. The `/` key focuses it; Escape clears it.

## UX rules

- Show the shortcut keycap while empty; swap it for a clear button once there is text.
- Search as people type after 250ms, and show a short spinner in the field while waiting.
- No results: say what was searched and offer a way forward (check spelling, clear filters). See EmptyState.

## Accessibility

- `role="search"` on the wrapper; the input has a visible or `aria-label` name.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
