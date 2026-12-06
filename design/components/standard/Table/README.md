# Table

Data table with sortable columns, row selection, row actions and a bulk action bar.

## Look

Card-style table: rounded, hairline rows, grey sentence-case headers, mono numbers aligned right. Sort arrows on sortable headers. Selected rows tint amber and a dark bulk bar appears above.

## UX rules

- Right-align numbers and money; left-align text. Use tabular figures.
- Make every sortable header a button with an arrow; show the active sort.
- Row actions appear on hover and focus, and stay visible on touch screens.
- Selecting rows reveals a bulk bar with the count and actions; it never hides the table header.
- Long tables paginate; empty tables show an EmptyState inside the card.

## Accessibility

- Real `<table>` with `<th scope>`; sorted column has `aria-sort`. Row checkboxes are named by the row.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).

## Standard v4

- What changed: Header cells are 40px tall glass with a hairline and 12px muted text; rows have a hover wash. Below 1440 wide a table can turn into a card list (`.bb-tablecard`). `settings.css` adds the Settings tables.
- Styled by: `packages/design-system/themes/standard/v4/charts.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: Row links and sort buttons are 44px below 1440 wide.
- The preview loads the v4 CSS, so it shows this look.
