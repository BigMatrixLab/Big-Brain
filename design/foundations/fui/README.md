# Big Brain FUI

The design system for **Big Brain**, the internal platform of Big-Matrix Solutions and Big-Matrix R&D Lab. The look is a HUD (the sci-fi interfaces from films and games), taken from the HUD kit in [`packages/hud-kit`](../../../packages/hud-kit): a near-black void with faint diagonal stripes, grey-teal panels with segmented outlines (dashed top-right edge, bright bottom-left bracket), chamfered corners, hatched header bands, pale grey selection, signal green and alert red. Dark only. Open `packages/hud-kit/templates/index.html` to see every piece.

**The one rule: cinematic frame, readable core.** Chrome around content can be as futuristic as we like. Content people read and type (chat, Log Book bullets, money, tables) stays plain, high-contrast and calm.

## Principles

1. **Legible first.** If an effect makes text, numbers or controls harder to read, the effect goes.
2. **Real data is the decoration.** No fake hex streams or invented readouts. Every ID, time, tick and gauge shows something true.
3. **Alive, but never in the way.** Ambient motion (grid, scanlines, radar sweeps) stays slow and at the edges; anything near what you are reading holds still. Focus mode switches the ambient layer off.
4. **One HUD layer.** One frame of chrome around content. Never a panel inside a panel.
5. **Signal colours mean something.** Green is interactive and live, bright green is done, orange is attention, red is alert, pale grey is the current selection. Never decorative, never the only cue.

## Voice

- Module and button names stay plain: Projects, Chat, Log Book, Finance, Documents. The futuristic feel comes from visuals, not renamed features.
- Buttons are verbs in two words or fewer: "Submit log", "Approve", "Add card".
- Micro labels (uppercase, tracked) are for three words or fewer. Sentences are never in capitals.
- No em dashes anywhere in the interface.
- Official documents (payslips, letters, invoices) use each entity's own letterhead, never this system.

## Colour

All colours are tokens; never type hex values in components. FUI's values point at the HUD kit's `--hud-*` palette, so edit `packages/hud-kit/tokens.css` and run `pnpm tokens`.

| Role | Tokens |
| --- | --- |
| Surfaces | `bg` (app background), `surface` (panels, sidebar), `surface-raised` (hover, selected, menus) |
| Lines | `grid` (background stripes only), `separator` (decorative frames), `control-border` (control borders, 4.0:1) |
| Text | `text` 14.6:1, `text-muted` 6.3:1, `text-label` 5.2:1 (micro labels) |
| Signal | `accent` signal green (#17d18e) for primary actions, focus, links and live markers; `accent-soft` for its fills; `on-accent` for text on a solid green button |
| Selection | `--hud-select` pale grey with `--hud-on-select` text: the current nav item, pressed toggles, the selected tab and page |
| Status | `success` bright green, `attention` orange, `danger` red (4.7:1), each with a `-soft` fill |
| Roles | `role-superadmin`, `role-researcher`, `role-research-assistant`, `role-software-developer` (defaults; Superadmins can add roles) |

Ratios are against `surface`. Text must be 4.5:1, control borders 3:1. The role colour picker refuses any colour below 4.5:1, and no default role is green, so names never look like links.

## Type

Two families from the HUD kit, self-hosted in `packages/hud-kit/fonts`:

- **Saira** (`--font-display`), variable weight and width, always a little condensed: titles, panel headers, nav labels, buttons, micro labels, hero numbers (light, 380).
- **Rubik** (`--font-body`): everything people read in full: chat, Log Book bullets, descriptions, forms.
- **Saira** again for data (`--font-mono`): money, IDs, timestamps, dates, counts, table numbers. Its figures are proportional by default, so FUI's CSS turns tabular figures on for every data style.
- **Noto Sans Bengali** is the fallback in every stack for Bangla names and the taka sign.

Body never below 14px (chat 15px); micro labels never below 11px.

## Shape

| Element | Rule |
| --- | --- |
| Source | Every rule in `packages/design-system/themes/fui/components.css` is taken from the HUD concept (`packages/hud-kit/reference/screen-2.html`) at twice its 1005px artboard: 1.4px lines become 3px, 3px gaps 6px, the 17px header band 36px. Nothing is kept from the earlier FUI. |
| Frame | Cards (panels, stat cards, lanes, lists, tables, dialogs, sign-in) keep the top-left corner square and cut the other three (`.bb-cut`, `chamfer-md` 10px). The 3px frame is broken as the concept's `.cframe` polylines: a hatched line (`#hatchLine`: "/" stripes, #8e9ea3 and #2f3a3d, 6px apart) along the top, round the corner and a third of the way down the right; a 6px gap; a soft line round the bottom-right and along the bottom; a bright bracket round the bottom-left; a dim left side below the header. |
| Fill | Cards are the panel colour at 70% (`--hud-glass-dense`) over the dim striped void. Menus, toasts and dialogs are solid. The sidebar is solid; the top bar is smoked glass with a blur. |
| Card header | Top bar (`.hdrband`): the code in white and the title muted, on band hatching, as wide as the title needs; the rest is the flat band with a short number in green ("02-05") or a status on the right; red band on alert cards. Sub header (`.infobar`): the info line on the left ("■ LAB · INTERNAL"), links and buttons as mini chips (`.mini`) on the right. No icons in FUI headers. |
| Card codes | A running code per card from `cardCode()` in `packages/ui`, `--bb-code`, or the card's kind (PNL, STA, LNE, LST, FND, TBL). Bottom-left: "REF" on the end of the bright bracket, a 6px gap, the code on a green line exactly its width, a 6px gap, then the soft line. Hidden from screen readers. |
| Buttons | The concept's list buttons (`.btn`): square fills in Saira, sentence case, a short tick at the bottom-right. Solid is the green RUN chip; secondary has a faint outline; danger is red hatched; pressed is the pale grey selection. |
| Selection | Pale grey (`--hud-select`, `--hud-tab`) for the current nav item, tab, page, step, menu item, segmented option, pressed toggle and today in the week rail; the selected tab and nav item cut their top-left corner (`.vtab`). |
| Fields | Info bars: the bar's fill with a faint outline; focus draws a green line under the field. Checkboxes and radios are squares; the switch and slider are bar graphs. |
| Tables | A card round the table with its caption in the top bar; heads in small Saira over a 2px rule; no row lines; condensed uppercase rows; the hovered or selected row on the pale band (`.rowhi`). Inside a panel the panel is the card. |
| Lists | Notifications and documents are list buttons 3px apart, each with a tick; unread rows are lit, their tick in the row's tone. Day labels are info bars. |
| Meters | Bar graphs: dark track, light or green fill, markers. Skeletons and loaders are tracks with a pale scan. |
| Background | Very dim 135deg stripes (`--hud-stripe-dim`) on `bg` across the whole screen, fixed while the page scrolls. The app shell is transparent in FUI so they show. |
| Focus | `ring-focus` (a 1px green ring) on everything focusable. No drop shadows except under menus. |
| Radii | None. `radius-none` everywhere; corners are cut, not rounded. |

Not used: rounded corners, glass blur, neumorphism, gradient fills, Material elevation, emoji.

## Spacing and density

A 4px base: `space-1` 4, `space-2` 8, `space-3` 12, `space-4` 16, `space-6` 24, `space-8` 32. Panels pad `space-4`, gaps between panels `space-6`. A Compact density setting tightens table rows (`bb-table--compact`) and card padding to `space-3`.

## Iconography

Line icons, 24px grid drawn at 16px, 1.5px stroke, square caps, never filled. Use Lucide (ISC licence) or icons drawn to the same rules. Never Material Icons. Icon-only buttons always carry an `aria-label` and a tooltip.

## Layout

- Desktop: icon sidebar (232px, collapses to a 64px rail) on the left, StatusBar (48px) on top, content in panels on the grid.
- Phones: sidebar becomes a bottom bar, panels stack, brackets and grid drop away, chamfers stay. Touch targets at least 44px.

## Accessibility

- Contrast as above in every component preview.
- Every interactive element is keyboard reachable with a visible focus glow.
- Status always pairs colour with an icon and a word.
- Decorative layers (grid, scanlines, brackets, radar sweeps) are `aria-hidden`.
- Reduced motion forces Focus mode on and turns transitions into fades of 100ms or less. No flashing faster than 3 times a second.

## Themes

Big Brain has two themes that share every component, class name and token name: **FUI** (this system) and **Standard** (the calm, everyday theme, light and dark). Only token values and `components/bundle.css` differ. People choose their theme in their profile; Standard is the default.

## Using this system

- Load `tokens.css` and `components/bundle.css`. Classes are prefixed `bb-`.
- Each component page shows its markup in the preview and its rules in the guidelines.
- Motion timings are in the **Motion** section; the sound set and its recipes are in **Sound** and the SoundKit component.
- Product rules behind the components: the Big Brain feature plan and FUI design plan in the repository (`docs/01-product`, `docs/04-design`).
