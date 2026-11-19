# @big-brain/hud-kit

A small template library for the HUD look: grey-teal frames on a near-black void, signal green, alert red and orange, chamfered corners, hatched header bands and condensed Saira type. It is plain CSS with no framework, so it works in React or in a static HTML page.

The FUI theme takes its colours, fonts and shapes from this kit (see [How FUI uses the kit](#how-fui-uses-the-kit)).

## Files

```
fonts/              Saira (variable weight and width) and Rubik 500/600, Latin subsets, self-hosted.
                    rubik-500-one.woff2 is the concept's flat-footed 1, opt-in as "Rubik Concept"
                    (--hud-font-body-concept), because it reads like a capital I in real numbers
fonts.css           @font-face rules for the files above
tokens.css          the palette and measures as --hud-* custom properties
hud.css             the hud- primitives
templates/index.html  gallery: the concept screen rebuilt from primitives, and a catalogue with copy-paste markup
reference/screen-2.html  the original concept screen, kept pixel for pixel as the visual source
```

Open `templates/index.html` in a browser to see every template. If the browser blocks local fonts, run `npx serve .` from the repo root and open `/packages/hud-kit/templates/`.

## Using it

```html
<link rel="stylesheet" href="@big-brain/hud-kit/fonts.css">
<link rel="stylesheet" href="@big-brain/hud-kit/tokens.css">
<link rel="stylesheet" href="@big-brain/hud-kit/hud.css">

<body class="hud hud-bg">
  <section class="hud-frame">
    <div class="hud-head">
      <h3 class="hud-title">FN03 <span class="hud-dim">GEO</span></h3>
      <span class="hud-head__spacer"></span>
      <button class="hud-x" aria-label="Close"></button>
    </div>
    <div class="hud-body">...</div>
  </section>
</body>
```

In a bundler (Next.js, Vite) import the three files from JavaScript or CSS: `import "@big-brain/hud-kit/fonts.css"`. Font URLs are relative, so the bundler copies the files.

To use only the palette, load `tokens.css` and read the `--hud-*` variables.

## Primitives

| Group | Classes |
| --- | --- |
| Scope and page | `hud` (fonts, colour), `hud-bg` (void with diagonal stripes that fade out down the page, as in the concept), `hud-bg--full` (stripes over the whole screen, fixed) |
| Type | `hud-title` (`hud-dim` for the second word, `hud-title--go`), `hud-label` (`--bright`, `--go`, `--alert`), `hud-copy`, `hud-data`, `hud-readout` (`b` for the bright part), `hud-pct`, `hud-sign` |
| Frame | `hud-frame` (segmented outline), `--plain`, `--go`, `--alert`, `--sm`, `--lg`, `hud-on-panel`; `hud-body`, `hud-foot`, `hud-foot__spacer` |
| Header | `hud-head`, `hud-head--alert`, `hud-head__spacer`, `hud-head__meta`, `hud-id`, `hud-x`, `hud-sq` (`--go`, `--alert`), `hud-info`, `hud-hair` |
| Tabs | `hud-rail`, `hud-vtab` (`aria-selected="true"` or `is-active`, `is-alert`, `--sm`) |
| Buttons | `hud-btn` (`aria-pressed="true"` or `is-selected`), `--hatch`, `--settings`, `--go`, `--alert`, `--warn`, `--plain`, `--up`, `--down`, `--wide`; `hud-btnlist`; `hud-chip` (`--go`, `--mute`, `--alert`); `hud-spot` (`--fill`, `--alert`, `--warn`); `hud-pager`, `hud-dots`; `hud-arrbox` (`--left`, `--right`) |
| Data | `hud-meter` with `<i>` children (`--at`, `--w`, classes `fill`, `hi`, `go`, `alert`, `lt`), `hud-bars`, `hud-table` (`is-off`, `is-hl` rows, `off`, `go` cells), `hud-badge`, `hud-tile` (`--x`, `--lit`), `hud-win`, `hud-ticks`, `hud-segs`, `hud-timer` |
| Corners | `hud-cut-tl`, `hud-cut-tr`, `hud-cut-br`, `hud-cut-bl` (clip-path, for small solid shapes only) |

### The frame

`hud-frame` draws the concept's glass card on any size of box: square top-left, chamfers at the other three corners, and a broken 2px outline. The dashed top-right edge runs a third of the way down the right side. After a gap, a soft line goes round the bottom-right corner and along the bottom to a short green mark. After another gap, a bright bracket turns the bottom-left corner, and a dim line runs up the left side to just under the header.

The element paints nothing itself. `::before` is the glass fill (`--hud-fill`, default `--hud-glass`, so the striped void shows through), clipped to the chamfered shape. `::after` is the outline, a ring `--hud-t` thick cut with `clip-path` and painted with the layers in `--hud-edges`; the gaps are where no layer reaches. Nothing inside the frame is clipped, so menus and tooltips still show.

Change the chamfer with `--hud-cc`, the fill with `--hud-fill` (`--hud-glass-dense` for a calmer 70% panel like FUI's, `hud-frame--solid` for an opaque one), the outline colour with `--hud-edge` (for `--plain`), or replace `--hud-edges` with your own background layers.

## Colours

| Token | Value | Use |
| --- | --- | --- |
| `--hud-void` | `#0c0e11` | Page |
| `--hud-panel` | `#121417` | Panels |
| `--hud-panel-raised` | `#1f2628` | Info bars, inputs, hover |
| `--hud-text` | `#dfe6ec` | Main text |
| `--hud-text-2` | `#8b98a4` | Secondary text |
| `--hud-text-3` | `#7d8995` | Labels, table heads |
| `--hud-line` | `#2b3135` | Dividers |
| `--hud-frame` | `#6b7877` | Control borders |
| `--hud-select` | `#9da3a4` | Selected button fill, with `--hud-on-select` text |
| `--hud-green` | `#17d18e` | Run, live, primary, focus |
| `--hud-red` / `--hud-red-text` | `#d4142f` / `#e64261` | Alert fills / alert text |
| `--hud-orange` | `#f45627` | Attention |

Contrast on `--hud-panel`: text 14.6:1, text-2 6.3:1, text-3 5.2:1, green 9.3:1, red text 4.7:1, orange 5.4:1. `--hud-text-dim` (4.0:1) and `--hud-text-faint` are for large titles and decoration only.

Where the concept put dark text on a red fill (vertical tab "02"), the kit uses a light ink (`--hud-red-ink`) so the label stays readable.

## How FUI uses the kit

- `tools/design-system/build-tokens.mjs` copies `tokens.css` into the top of `packages/design-system/themes/fui/tokens.css`, so the `--hud-*` variables are always on the page with FUI.
- FUI's `tokens.json` points its shared tokens at the kit (`"accent": "{hud-green}"`), so changing the kit's palette changes FUI. Run `pnpm tokens` after editing `tokens.css`.
- FUI's `fonts.css` and the web app import `fonts.css` from here.
- FUI's `components.css` is written from `reference/screen-2.html` at twice the concept's scale and styles the shared `bb-` classes with the same pieces as `hud.css` (frame, header band, info bar, mini chips, list buttons, vertical tabs, bar graphs, R4 table). The app never uses `hud-` classes directly, because Standard does not load them.
