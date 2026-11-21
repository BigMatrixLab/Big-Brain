# Breadcrumbs

Shows where a page sits and lets people go up a level.

## Look

Chips joined by "/". A home chip starts the trail, every level is a soft chip, and the current place is the ink chip (not a link). Trails longer than four levels fold their middle into a "···" chip that opens a menu. The app toolbar's trail uses the same look.

## UX rules

- Use on pages two or more levels deep (Projects, then a project, then a card).
- Shorten the middle with an ellipsis menu when the trail is longer than four items.

## Accessibility

- `<nav aria-label="Breadcrumb">` with an ordered list; the last item has `aria-current="page"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
