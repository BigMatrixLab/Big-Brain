# Table

Data table with sortable columns, row selection, row actions and a bulk action bar.

## Look

Card-style table: rounded, hairline rows, grey sentence-case headers, mono numbers aligned right. Sort arrows on sortable headers. Selected rows tint amber and a dark bulk bar appears above.

## UX rules

- Right-align numbers and money; left-align text. Use tabular figures.
- Make every sortable header a button with an arrow; show the active sort.
- Standard: row actions are always visible, in a right-aligned column headed "Actions". FUI: they are always visible, dimmed until the row is hovered or focused (full strength on touch screens), and the header is for screen readers only.
- Selecting rows reveals a bulk bar with the count and actions; it never hides the table header.
- Long tables paginate; empty tables show an EmptyState inside the card.

## Accessibility

- Real `<table>` with `<th scope>`; sorted column has `aria-sort`. Row checkboxes are named by the row.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
