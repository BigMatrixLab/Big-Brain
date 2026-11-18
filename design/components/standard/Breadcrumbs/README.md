# Breadcrumbs

Shows where a page sits and lets people go up a level.

## Look

Grey text with chevrons; a home icon starts the trail; the current page is bold and not a link.

## UX rules

- Use on pages two or more levels deep (Projects, then a project, then a card).
- Shorten the middle with an ellipsis menu when the trail is longer than four items.

## Accessibility

- `<nav aria-label="Breadcrumb">` with an ordered list; the last item has `aria-current="page"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
