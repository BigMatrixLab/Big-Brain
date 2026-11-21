# 0014. Standard theme: ink on paper

- **Status:** Accepted
- **Date:** 2026-11-21

## Context

The Standard theme was a grey, rounded, Apple-like system with a warm amber accent on every control: primary buttons, the active nav item, tab underlines, today in the week rail, the selected calendar day and every panel icon. A design critique (score 27/40) found alarm inflation, broken type tokens (`--type-body` and `--type-figure` computed to nothing), monospace money, about 400 text nodes at 10 to 11px, 17 different radii, contrast failures on small tags and avatars, and a dark mode whose cards sat lower than the page.

The owner wanted Standard to look current, authored and calm for all-day use, with its own identity. The logo stays. FUI must not change.

## Decision

- **Ink marks selection and the main action.** A new set of Standard-only tokens: `ink`, `on-ink`, `ink-muted`, `ink-raised`, `ink-line`. Ink is near black in light mode and paper in dark mode. The Solid button, the active nav item, the open tab, the chosen segment, the current page, today and the selected calendar day are ink capsules.
- **The personal accent becomes a highlight.** The colour picked in Settings > Appearance (amber by default) stays for switches, checkboxes, progress, chart highlights, unread dots, links and the logo. The stored accent ids and the database default do not change.
- **Paper and panels.** Paper ground (#efefed light, #0c0c0d dark), white panels at a 20px radius with a 0.5px edge and a long soft shadow instead of a 1px border. Board lanes sit below their cards in both modes.
- **Type.** Geist Variable for all UI and display text, Geist Mono for references only. Money and times use the UI face with tabular figures; large figures are light (300) with proportional figures.
- **One ink card per screen.** The class `bb-ink` inverts one surface (This week's log on Home, Balance on Finance). FUI has no rule for it.
- **Colour only for status.** Panel and stat icons are neutral; red appears once per problem.
- The generator no longer emits self-referencing type aliases.

## Consequences

- Ink tokens exist only in Standard. This is an exception to token parity in decision 0008: FUI never reads them, and shared components must not depend on them outside Standard CSS.
- The rule "One Solid (amber) button per view" becomes "One Solid (ink) button per view".
- All of this lives in `packages/design-system/themes/standard/` (tokens and the "Ink world (v3)" layer of components.css). Reverting it means removing that layer and restoring the token values.
- Fonts add about 56 KB for Latin (Geist and Geist Mono, variable, self-hosted for offline use).
