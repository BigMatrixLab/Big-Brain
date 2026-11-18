# Big Brain FUI

The design system for **Big Brain**, the internal platform of Big-Matrix Solutions and Big-Matrix R&D Lab. The look is a full cinematic FUI (the sci-fi interfaces from films and games): a green-black void, hairline frames, chamfered corners, corner brackets, tick marks and phosphor green signal light. Dark only.

**The one rule: cinematic frame, readable core.** Chrome around content can be as futuristic as we like. Content people read and type (chat, Log Book bullets, money, tables) stays plain, high-contrast and calm.

## Principles

1. **Legible first.** If an effect makes text, numbers or controls harder to read, the effect goes.
2. **Real data is the decoration.** No fake hex streams or invented readouts. Every ID, time, tick and gauge shows something true.
3. **Alive, but never in the way.** Ambient motion (grid, scanlines, radar sweeps) stays slow and at the edges; anything near what you are reading holds still. Focus mode switches the ambient layer off.
4. **One HUD layer.** One frame of chrome around content. Never a panel inside a panel.
5. **Signal colours mean something.** Green is interactive, cyan is done, amber is attention, red is alert. Never decorative, never the only cue.

## Voice

- Module and button names stay plain: Projects, Chat, Log Book, Finance, Documents. The futuristic feel comes from visuals, not renamed features.
- Buttons are verbs in two words or fewer: "Submit log", "Approve", "Add card".
- Micro labels (uppercase, tracked) are for three words or fewer. Sentences are never in capitals.
- No em dashes anywhere in the interface.
- Official documents (payslips, letters, invoices) use each entity's own letterhead, never this system.

## Colour

All colours are tokens; never type hex values in components.

| Role | Tokens |
| --- | --- |
| Surfaces | `bg` (app background), `surface` (panels, sidebar), `surface-raised` (hover, selected, menus) |
| Lines | `grid` (background grid only), `separator` (decorative frames, 1.4:1), `control-border` (control borders, 4.4:1) |
| Text | `text` 16.7:1, `text-muted` 8.4:1, `text-label` 6.1:1 (micro labels) |
| Signal | `accent` phosphor green for everything interactive; `accent-soft` for its fills; `on-accent` for text on a solid green button |
| Status | `success` cyan, `attention`, `danger`, each with a `-soft` fill |
| Roles | `role-superadmin`, `role-researcher`, `role-research-assistant`, `role-software-developer` (defaults; Superadmins can add roles) |

Ratios are against `surface`. Text must be 4.5:1, control borders 3:1. The role colour picker refuses any colour below 4.5:1, and no default role is green, so names never look like links.

## Type

Three families, each with one job, all from Google Fonts (self-hosted in the app):

- **Chakra Petch** (`--font-display`): titles, panel headers, nav labels, buttons, micro labels, hero numbers.
- **Inter** (`--font-body`): everything people read in full: chat, Log Book bullets, descriptions, forms.
- **JetBrains Mono** (`--font-mono`): money, IDs, timestamps, dates, counts, table numbers, with tabular figures.
- **Noto Sans Bengali** is the fallback in every stack for Bangla names and the taka sign.

Body never below 14px (chat 15px); micro labels never below 11px.

## Shape

| Element | Rule |
| --- | --- |
| Chamfers | `chamfer-md` (10px) on panels and cards, top-left and bottom-right; `chamfer-sm` (6px) bottom-right on buttons, tags, avatars; `chamfer-lg` (16px) on modals and sign-in. Use `.bb-cut`; set `--bb-bg` to the colour behind. |
| Corner brackets | `bracket-size` arms in `accent`, only on the focused or selected panel and the dragged card (`.bb-bracketed`). |
| Lines | 1px hairlines. No drop shadows anywhere. |
| Glow | `ring-focus` on focus and the active item; `ring-danger` on errors; `glow-success` and `glow-attention` on live states. Never on body text. |
| Background | 24px `grid` on `bg` only (`.bb-gridbg`), with a 3% scanline overlay (`opacity-scanline`). |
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
