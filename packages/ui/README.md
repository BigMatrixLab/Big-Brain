# @big-brain/ui

Shared React components for Big Brain (decision 0010).

- Each component renders the same `bb-` markup as its preview in `design/components/standard/<Component>/preview.html`, with every state from its README.
- The look comes from the active theme's `components.css` (Standard or FUI), which `apps/web` loads and swaps with the tokens. Components never branch on the theme in TypeScript.
- Icons are `lucide-react` 1.66.0, only names from `packages/design-system/icons/icons.json` (plus chevrons, check and x for control affordances). Render them with `className="bb-ico"` and `aria-hidden`.
- Folders follow the build order in `HANDOFF.md`: `actions`, `forms`, `overlays`, `display`, `data`, `modules`.
- File names are kebab-case; components are PascalCase and forward refs where a native element sits underneath.
- Every component is shown in all states on `/dev/components` in `apps/web`.
