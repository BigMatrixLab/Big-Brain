# 0010. React components use each theme's reference CSS

- **Status:** Accepted
- **Date:** 2026-11-19

## Context

Every component already has a reviewed visual spec in two forms: `bb-` markup in `design/components/standard/<Component>/preview.html` and a full stylesheet per theme in `packages/design-system/themes/<theme>/components.css`. FUI's look depends on things that are awkward in utility classes (chamfered corners drawn with gradients, scanlines, glows). Re-expressing 56 components twice in Tailwind utilities would take weeks and drift from the previews.

## Decision

- React components in `packages/ui` render the same `bb-` class names and structure as the Standard previews, with every state from their README.
- `apps/web` loads the active theme's `tokens.css` and `components.css` and swaps both when the theme changes (as decision 0008 describes). `components.css` is placed in Tailwind's `components` layer at build time, so utilities can still adjust a component and Tailwind's base styles never override it.
- Page layout (grids, spacing, widths, responsive rules) uses Tailwind token utilities. Component looks stay in the theme CSS.
- Components never branch on the theme in TypeScript.

## Consequences

- The app matches the design gallery in Standard light, Standard dark and FUI from the first build.
- A visual change to a component is made once in the theme's `components.css` (and its preview), not in React.
- If we later move styles into the components themselves, the component APIs do not change, so pages are unaffected.
