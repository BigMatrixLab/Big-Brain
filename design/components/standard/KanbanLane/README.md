# KanbanLane

A list on a board with its count, quick actions and an Add card button at the bottom.

## Look

Grey rounded lane, 280px, with the name, a count pill and two icon buttons. Add card sits at the bottom as a quiet row with a plus. The drop target shows a dashed amber outline.

## UX rules

- Add card is always visible at the end of each lane; pressing N adds to the focused lane.
- Lanes can set a limit; going over turns the count indigo with a tooltip.
- Collapse a lane to its name and count when it is not in use.

## Accessibility

- Lanes are labelled regions; drag and drop has the keyboard alternative described on KanbanCard.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
