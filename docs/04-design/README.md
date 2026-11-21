# Design

Where the design system lives, how the two themes work, and the rules every screen follows. The hand-off for building pages is [`HANDOFF.md`](../../HANDOFF.md).

## Where things are

| What | Where |
| --- | --- |
| Tokens, theme CSS, Tailwind bridge | `packages/design-system/` |
| Brand books (colour, type, shape, voice, motion, sound) | `design/foundations/standard/`, `design/foundations/fui/` |
| Component guidelines and previews | `design/components/<theme>/<Component>/` |
| Local gallery | `design/components/index.html` |
| Icon vocabulary | `packages/design-system/icons/icons.json` |
| Decisions | [0008 two themes](../17-decisions/0008-two-themes-standard-and-fui.md), [0009 Lucide icons](../17-decisions/0009-lucide-icons.md) |

## Two themes

- **Standard** (default): ink on paper. A paper ground, white panels with a hairline edge and soft depth, Geist type. Ink (near black, paper in dark mode) marks what is selected and the main action; the personal accent (amber by default) is a highlight for switches, progress, chart highlights and unread dots; indigo for attention; green for done; red for problems. One inverted ink card per screen at most. Light and dark modes follow the device ([0014](../17-decisions/0014-standard-ink-world.md)).
- **FUI** (optional): futuristic heads-up display for people who want it. Dark only, chamfered corners, signal green, scanlines, optional interface sounds.

People pick a theme, a mode (Standard only) and sounds in their profile. Both themes share every component, class name and token name.

## UX principles

From Apple's Human Interface Guidelines, Nielsen Norman Group research and WCAG 2.2. Full text in `design/foundations/standard/README.md`.

1. Say what will happen: buttons are verb plus noun, confirmations repeat the verb.
2. One prominent action per view.
3. Undo beats "Are you sure?". Only irreversible actions ask first, and their Danger button is never the default.
4. Validate when a field is left, say how to fix it, clear the error as soon as it is fixed.
5. Never leave people waiting blind: skeletons, spinners with a new label, progress with Cancel.
6. Every empty list says why and offers the next step.
7. Status is never colour alone: icon, word and colour together.
8. Targets at least 24px (44px on touch), visible focus ring, keyboard and menu alternatives for hover and drag.
9. Keep people's work: drafts auto-save, failed sends keep their text.

## Fixed rules

- Tailwind CSS with our own components. No Material Design look, no Material icons.
- Role colours come from the API and are shown as name colour plus a text badge.
- Money in taka with lakh grouping (1,25,000), mono tabular figures. Dates like "Thu 20 Nov", times in Dhaka time.
- Entity labels are **Solutions** and **Lab**.
- No em dashes in UI copy.
- Installable web app (PWA) that works on desktop and phone browsers.
