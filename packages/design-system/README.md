# @big-brain/design-system

Design tokens and theme stylesheets for Big Brain. Two themes share one vocabulary of class names and token names, so every screen works in both:

| Theme | Modes | Feel | Default |
| --- | --- | --- | --- |
| **Standard** | Light, Dark, Auto (follows the device) | Calm, rounded, Apple-like, amber accent | Yes, for everyone |
| **FUI** | Dark only | Futuristic HUD from [`@big-brain/hud-kit`](../hud-kit): grey-teal segmented frames, chamfered corners, hatched header bands, signal green, optional sounds | Chosen per person in their profile |

Decision record: [0008](../../docs/17-decisions/0008-two-themes-standard-and-fui.md). Icons: [0009](../../docs/17-decisions/0009-lucide-icons.md).

## Files

```
themes/
  standard/
    tokens.json       source of truth (colours per mode, type, spacing, radius, shadows)
    tokens.css        CSS custom properties, generated from tokens.json
    components.css    reference styles for every bb- component
    fonts.css         web fonts (temporary Google Fonts import)
  fui/                same four files
tailwind.css          Tailwind v4 bridge: utilities that point at tokens
icons/icons.json      the icon vocabulary (Lucide names and meanings)
```

`tokens.json` is the source of truth. After editing it, run `pnpm tokens` (or `node tools/design-system/build-tokens.mjs`) to rebuild `tokens.css`. Never edit `tokens.css` by hand.

FUI's palette, fonts and chamfer sizes live in the HUD kit (`packages/hud-kit/tokens.css`). The build copies the kit's `--hud-*` tokens into the top of `fui/tokens.css`, and FUI's `tokens.json` points at them (`"accent": "{hud-green}"`). Edit the kit, then run `pnpm tokens`.

The design reference lives in [`design/`](../../design): brand books in `design/foundations/<theme>/`, every component's guidelines and live preview in `design/components/<theme>/<Component>/`, and a local gallery at `design/components/index.html`.

## Switching theme and mode

Set two attributes on `<html>` and load one theme's stylesheets:

```html
<html data-theme="standard" data-mode="auto">   <!-- auto | light | dark -->
<link rel="stylesheet" href="/themes/standard/fonts.css">
<link rel="stylesheet" href="/themes/standard/tokens.css">
<link rel="stylesheet" href="/themes/standard/components.css">  <!-- only if you use the bb- classes -->
```

- Both themes' `components.css` use the same selectors, so load exactly one theme at a time. Switching theme swaps the `<link>` hrefs and the `data-theme` value; it does not reload the page.
- `data-mode` only matters for Standard. With `auto` (or no attribute) it follows `prefers-color-scheme`.
- Save the choice in the person's profile and also in `localStorage`, and set the attributes in an inline script in `<head>` before first paint, so there is no flash of the wrong theme.

## Accent colours

People choose a primary colour per theme in Settings > Appearance. Each theme's `tokens.json` lists its options under `accents` (id, name, swatch, contrast note and the tokens it overrides); `pnpm tokens` turns them into `:root[data-accent="id"]` rules in `tokens.css`. The app sets `data-accent` on `<html>` before first paint, next to `data-theme`.

- Standard: green (default), amber, blue, violet, pink, teal, graphite, orange, lime, cyan, fuchsia, navy, slate, sage (14, as many as FUI). Each overrides `accent`, `accent-text`, `accent-soft`, `on-accent` and `ring-focus` in light and dark. Amber is the original accent and overrides nothing. Indigo (attention) is left out.
- FUI: signal green (default), cyan, teal, lime, amber, magenta, plasma orange, lemon, purple, sakura pink, mint, radium, arc blue, fuchsia. Each overrides the `--hud-green` family; done stays green.
- The ids are also in `STANDARD_ACCENTS` and `FUI_ACCENTS` (`@big-brain/types`), the API validation and the `user` table; `apps/web/src/shared/theme/appearance.test.ts` checks the lists match.
- The logo (`.bb-logo`) is the PNG used as a mask, filled with the accent, so it follows the choice. The browser tab icon is redrawn in the accent too (`apps/web/src/shared/theme/accent-favicon.tsx`). Installed-app and home-screen icons are fixed files and stay green.

## Using tokens in code

Import the bridge in the app's Tailwind entry, after the active theme's `tokens.css` is on the page:

```css
@import "tailwindcss";
@import "@big-brain/design-system/tailwind.css";
```

Then write utilities that point at tokens, never raw colours:

```tsx
<section className="bg-surface text-text rounded-card shadow-card border border-separator">
  <h2 className="type-panel-title fui:uppercase">Lab budget</h2>
  <p className="type-meta text-text-muted">Updated 2 min ago</p>
</section>
```

Rules:

- Never hard-code a colour, radius, shadow or font. If a token is missing, add it to both themes' `tokens.json`.
- Use the shared type aliases (`type-page-title`, `type-ui`, `type-meta`, `type-figure` ...). They map to each theme's own scale.
- Theme-only looks (FUI chamfers, scanlines, glows; Standard blur and elevation) go through the `fui:` and `standard:` variants or the reference CSS, never through `if (theme === ...)` in components.
- Role colours in the app come from the API per role. The `role-*` tokens are only the defaults and the colours used in previews.

## Shared and theme-only tokens

| Kind | Shared names | Standard only | FUI only |
| --- | --- | --- | --- |
| Colour | `bg`, `surface`, `surface-raised`, `grid`, `separator`, `control-border`, `text`, `text-muted`, `text-label`, `accent`, `accent-text`, `accent-soft`, `on-accent`, `success`, `attention`, `danger`, `overlay`, `role-*` | `success-soft`, `attention-soft`, `danger-soft` | |
| Space | `space-1` 4 to `space-8` 32 | | |
| Radius | | `radius-sm` 6, `radius-md` 10, `radius-lg` 14, `radius-xl` 20, `radius-pill` | `radius-none`, `radius-dot`, `chamfer-sm/md/lg`, `bracket-size` |
| Shadow | `ring-focus`, `ring-danger` | `elevation-1/2/3` | `glow-success`, `glow-attention` |
| Other | `opacity-disabled` | `blur-chrome` | `opacity-scanline` |
| Type | aliases `type-hero` ... `type-figure` | `large-title` ... `figure` | `display-hero` ... `data-base` |

Accent rule (Standard): `accent` is for fills (main buttons, switches, selection) with `on-accent` text. Text, links and chart lines use `accent-text`, because bright amber on white is too faint to read.
