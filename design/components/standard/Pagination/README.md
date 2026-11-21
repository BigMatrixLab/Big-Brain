# Pagination

Move through long lists page by page, with the total always visible.

## Look

The range in words on the left ("Showing **21 to 40** of 312 requests"). On the right: raised square arrow buttons (their names stay "Previous" and "Next"), page numbers as soft squares, the current page in ink. Long runs fold with "…" and keep the first and last page. On phones the range sits on its own line above the steps.

There is no rows-per-page control: the component takes a fixed page size.

## UX rules

- Say what is shown ("Showing 21 to 40 of 312"), with a noun when the list has one.
- Disable Previous on the first page instead of hiding it, so the layout does not jump.
- Prefer "Load more" for feeds (Chat, Activity) and pages for tables.

## Accessibility

- `<nav aria-label="Pagination">`; the current page uses `aria-current="page"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
