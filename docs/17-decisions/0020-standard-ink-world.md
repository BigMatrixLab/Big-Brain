# 0020. Standard v4 "ink world" look

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Standard grew screen by screen and the modules looked different from each other. The owner approved one calm look for every Standard screen, called the ink world (mockups in `design/components/standard/_redesign`, plan in `docs/01-product/standard-v4-plan.md`). It must work at 390, 768, 1024 and 1440 wide, in light and dark, and it must not change FUI (decision 0008).

## Decision

The look:

- One calm look across all modules: Projects, Chat, Log Book, Finance, Documents, Meetings, People, Leave and Settings.
- A glass context panel sits beside a dark ink rail. Overlays (dialogs, menus, sheets, sign-in) use the same glass.
- Tap targets are 44px below 1440 wide and 24px at 1440 and above.
- Sections use container queries (the `.bb-cq` wrapper), so they follow the width of the content column, not the screen.
- Text contrast is at least 4.5:1. Status tags are at least 7.5:1 in light mode and 6.15:1 in dark mode.

How it is built:

- Standard-only CSS lives in `packages/design-system/themes/standard/v4/*.css`. `apps/web/scripts/sync-themes.mjs` loads it in `STANDARD_V4` order (base, shell, nav, charts, cards, forms, overlays, chat, fund-tracker, finance, people, documents, leave, settings) after the base Standard theme, then adds the voice layer (`voice-tokens.css`, `voice.css`). FUI never loads these files.
- Markup only adds classes. A new element that exists only in Standard gets `fui:hidden`. Old structure that Standard drops gets `standard:hidden`. No class FUI uses is removed or renamed.
- No theme branching in TypeScript.
- A measured gate checks every page: `scripts/design/v4-gate.mjs` with the page list in `scripts/design/v4-pages.json`. It runs each page at 4 widths in 2 modes and checks target size, contrast, overflow and focus. A waiver must say why the reading is wrong and until when.

## Consequences

- Two themes are still one codebase (decision 0008). FUI stays as it was.
- A new Standard screen must add v4 rules in the matching CSS file and add its pages (and states) to `v4-pages.json`.
- A waiver with `until` set to "none" is a known false reading of the gate, for example a measurement taken behind a sheet. It is not a promise to fix later.
- Component READMEs and previews under `design/components/standard/` describe the v4 look.
- The merged gate after Phase 16 is 128 pages x 4 widths x 2 modes = 1024 checks (`docs/04-design/v4-port-log.md`).
