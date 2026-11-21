# Matrix

People by week grid for the Log Book: who submitted, who was late, who is missing.

## Look

Square tiles with an icon each: ink tile with a check for submitted, white tile with an indigo ring and clock for late, red hatch with a cross for missing, an empty ring for this week. The current week's header is underlined in the accent. Hover a tile for a glass tooltip with the week and its status word. Standard v4 (decision D2.8).

## UX rules

- Every cell carries an icon, so the grid reads in greyscale.
- The legend sits under the grid and uses the same cells.
- The CEO is exempt and does not appear.

## Accessibility

- Each cell has a text label; the grid is a table for screen readers.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
