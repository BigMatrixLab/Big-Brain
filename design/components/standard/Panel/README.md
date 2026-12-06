# Panel

The basic container: a rounded card with an icon, title, optional meta and actions, body and optional footer.

## Look

White card, 14px radius, hairline border, soft shadow. Header holds a small icon tile, the title, a muted meta value and up to two icon buttons. Selected: amber 2px ring.

## UX rules

- One idea per panel. The title is a noun ("Budget", "This week"), the meta is the freshest fact ("Updated 2 min ago").
- Put the panel's main action in the header ("View all") and keep footers for form buttons.
- Collapsible panels show a chevron and remember their state per person.

## Accessibility

- Panel title is a heading (`h2` or `h3`) so screen-reader users can jump between panels.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).

## Standard v4

- What changed: Panels have no border: 20px radius, `--surface` fill and a card shadow; the head has 18px top padding and a 16px display-font title.
- Styled by: `packages/design-system/themes/standard/v4/cards.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: Buttons and icon buttons inside panels follow the Button targets.
- The preview loads the v4 CSS, so it shows this look.
