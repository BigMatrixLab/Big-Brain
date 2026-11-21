# SegmentBar

A rounded progress bar for budget heads, quotas and completion.

## Look

One continuous 8px bar on a grey track: ink fill, 2px surface gaps at the quarters, and an optional amber pace line (`pace`) for where spending should be by now. Over the limit the part past it is hatched red and a tag says by how much. Standard v4 (decision D2.7).

## UX rules

- Write both numbers (used of total) next to the bar; the bar alone is not precise.
- Turn indigo at 90% and red past 100%, with a word, not only a colour.

## Accessibility

- `role="meter"` with values and a label.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
