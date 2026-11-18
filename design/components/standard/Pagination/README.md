# Pagination

Move through long lists page by page, with the total always visible.

## Look

Rounded buttons; Previous and Next carry chevrons and words; the current page is filled amber. The range text sits on the right.

## UX rules

- Say what is shown ("21 to 40 of 312").
- Disable Previous on the first page instead of hiding it, so the layout does not jump.
- Prefer "Load more" for feeds (Chat, Activity) and pages for tables.

## Accessibility

- `<nav aria-label="Pagination">`; the current page uses `aria-current="page"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
