# Table

Data table with sortable columns, row selection, row actions and a bulk action bar.

## Look

White panel, no vertical rules: hairline rows, a glass sticky header in grey sentence case, numbers right-aligned in tabular figures. Sortable headers show a faint arrow that turns solid when sorted. Row actions appear on hover or focus (always shown on touch). The selected row is tinted with a 3px ink edge on the left. On phones the rows become two lines inside the same panel: the first column and the first number on top, the rest underneath. Standard v4 (decision D2.2).

## UX rules

- Right-align numbers and money; left-align text. Use tabular figures.
- Make every sortable header a button with an arrow; show the active sort.
- Row actions appear on hover and focus, and stay visible on touch screens.
- Selecting rows reveals a bulk bar with the count and actions; it never hides the table header.
- Long tables paginate; empty tables show an EmptyState inside the card.

## Accessibility

- Real `<table>` with `<th scope>`; sorted column has `aria-sort`. Row checkboxes are named by the row.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
