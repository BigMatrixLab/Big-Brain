# Gauge

A ring showing one percentage, such as budget used or logs submitted.

## Look

A ring of 60 ticks: grey ticks for the rest, ink ticks up to the value and the last filled tick in the tone (the accent by default, red when over). Light figure in the centre, the label underneath. Standard v4 (decision D2.6).

## UX rules

- One number per ring; label says what 100% is.
- Use rings sparingly on dashboards; a SegmentBar is easier to compare.

## Accessibility

- The SVG has `role="img"` and a label with the value.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
