# Design

UI design reference for Big Brain. Tokens and stylesheets live in [`packages/design-system`](../packages/design-system); this folder holds the brand books and every component's guidelines and preview.

| Folder | What is in it |
| --- | --- |
| `foundations/standard/` | Standard brand book (`README.md`), `motion.md`, `sound.md` |
| `foundations/fui/` | FUI brand book, `motion.md`, `sound.md` |
| `components/standard/<Component>/` | `README.md` (look, states, UX rules, accessibility) and `preview.html` |
| `components/fui/<Component>/` | The same for FUI |
| `components/index.html` | Local gallery: every preview, with theme and light or dark switch |
| `patterns/`, `layouts/`, `user-flows/`, `wireframes/`, `prototypes/` | Page-level work, to be added |

## Viewing the previews

Open `design/components/index.html` in a browser straight from the clone. Each preview is a standalone HTML file that loads the theme from `packages/design-system/themes/<theme>/`. Add `?mode=dark` to a Standard preview's URL to see dark mode.

If your browser blocks local iframes, serve the repo root instead: `npx serve .` and open `/design/components/`.

## Live versions

The same systems are published as Claude design-system artifacts (same content, browsable with comments):

- Standard: https://claude.ai/artifact/PNTdoJ3fJQYnaFBFoNvYqp
- FUI: the "Big Brain FUI" design system in the owner's artifacts

The repo copy is what the code follows. If the two differ, the repo wins; update the artifact afterwards.

## Status

- **Standard** has had a full UX pass: Lucide icons, icon tiles, inline validation, Undo, empty and loading states, target sizes. Its previews are the reference for markup and behaviour.
- **FUI** has the same 56 components but predates that pass: it still uses an earlier hand-drawn icon set and fewer states. When building, use Standard's markup and behaviour and FUI's look (`themes/fui/components.css`).
