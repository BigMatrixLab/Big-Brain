# LineChart

Change over time, such as monthly spending against plan.

## Look

A 2px ink line over a soft ink wash, hairline grid, a dashed grey plan line, and the current point in the accent with a halo. Optional hero figure above the plot (`headline`: value, unit and a change capsule). Hover or keyboard focus shows a dashed crosshair and a glass tooltip. A legend appears for two or more series, and "View as table" sits at the foot. Standard v4 (decision D2.3).

## UX rules

- Start the money axis at zero. Label units in the title (BDT thousands).
- Legend uses line samples (solid, dashed), not colour alone.
- Offer the data as a table behind a "View as table" link.

## Accessibility

- Summarise the trend in the SVG label.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
