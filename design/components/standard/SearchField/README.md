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

## Standard v4

- What changed: A pill field, 44px high, with a 18px search icon at the left and room for the clear button at the right; the surface fill and edge replace the old border.
- Styled by: `packages/design-system/themes/standard/v4/forms.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: 44px high at all widths.
- The preview loads the v4 CSS, so it shows this look.
