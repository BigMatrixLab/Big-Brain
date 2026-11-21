# StatCard

One headline number with its icon, label, trend and comparison.

## Look

White card with a neutral icon tile and the label on top, then a light hero figure (proportional digits) with the change in a soft capsule beside it; the capsule drops under the figure when the figure is wide. Only the capsule's icon carries the colour; the words stay in text colours. A linked card shows a round arrow at the top right (hidden on very narrow cards) and the whole card is the link. Optional: a mini chart along the bottom, a progress bar, or a sparkline wash that runs to the card's side and bottom edges (`spark`). One card per screen may be the ink card (`bb-ink`), which turns paper in dark mode. Standard v4: `themes/standard/v4/charts.css` (decision D2.1).

## UX rules

- Say what the number is compared with ("vs October"). A trend without a baseline is noise.
- Green up is good only when up is good. For spending, an increase uses neutral or attention colour.
- The whole card links to the detail page.

## Accessibility

- The trend is written as text ("up 12% vs October"), not only an arrow.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
