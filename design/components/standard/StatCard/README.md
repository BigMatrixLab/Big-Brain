# StatCard

One headline number with its icon, label, trend and comparison.

## Look

White card: icon tile and label on top, a large bold number, then a coloured trend arrow with the comparison in words. Optional mini progress bar.

## UX rules

- Say what the number is compared with ("vs October"). A trend without a baseline is noise.
- Green up is good only when up is good. For spending, an increase uses neutral or attention colour.
- The whole card links to the detail page.

## Accessibility

- The trend is written as text ("up 12% vs October"), not only an arrow.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).

## Standard v4

- What changed: Stat grids follow the content column: 1 column, 2 from 400px and 3 from 560px of container width (`.bb-cq`). `charts.css` and `shell.css` carry the stat pieces on Home and Dashboard.
- Styled by: `packages/design-system/themes/standard/v4/cards.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: Cards that link out give the link a 44px target below 1440 wide.
- The preview loads the v4 CSS, so it shows this look.
