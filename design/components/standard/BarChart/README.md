# BarChart

Compare categories, such as spending by budget head.

## Look

One series: grey bars at most 24px wide with a 4px rounded data end and a square foot on the baseline; the hovered or focused bar turns ink and its value moves into a dark capsule above it. Grouped bars sit side by side in ink, accent, then greys, with a legend. "View as table" at the foot. Standard v4 (decision D2.4).

## UX rules

- Sort bars by value unless the categories have a natural order.
- Write values on the bars so nobody has to read the axis.

## Accessibility

- Values in the SVG label and as text on the bars.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
