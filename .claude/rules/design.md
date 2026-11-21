# Design

Rules for every screen and component. Full reference: `docs/04-design/README.md`, `packages/design-system/README.md`, `design/`.

- Before building a component or screen, read the matching `design/components/standard/<Component>/README.md` and open its `preview.html`. Match its markup, states and copy patterns.
- Two themes, one codebase (decision 0008). Every screen must work in Standard light, Standard dark and FUI. Never branch on the theme in TypeScript; use tokens, the `fui:` and `standard:` Tailwind variants, or the theme CSS.
- Use tokens only, through `packages/design-system/tailwind.css` utilities (`bg-surface`, `text-text-muted`, `rounded-card`, `shadow-card`, `type-ui` ...). No hex colours, raw radii, raw shadows or font names in components.
- Standard accent: `bg-accent` with `text-on-accent` for fills; `text-accent-text` for amber text, links and lines.
- Icons: Lucide only, from the vocabulary in `packages/design-system/icons/icons.json` (decision 0009). Icons sit next to words; icon-only buttons need a tooltip and an `aria-label` with the action.
- One Solid (ink) button per view. In Standard, ink (`--ink`, `--on-ink`) marks selection and the main action; the personal accent is a highlight only (decision 0014). Labels are verb plus noun, never "OK". Destructive buttons are never the default.
- Prefer Undo to confirmation dialogs. Confirm only what cannot be undone, repeating the verb in the button.
- Forms: visible labels, validate on blur, error text says how to fix it, clear it as soon as it is fixed.
- Every list and table has loading (skeleton), empty (icon, title, one line, action) and error (what happened, Retry) states.
- Status always shows an icon and a word as well as a colour.
- Targets at least 24px, 44px on touch screens. Visible focus ring on everything. Drag and drop and hover actions also work from the keyboard and a menu.
- Money: taka with lakh grouping (`৳1,25,000.00`), mono tabular figures, from integer poisha. Dates: "Thu 20 Nov 2026"; times in Dhaka time.
- Entities are called Solutions and Lab. Module names stay plain: Projects, Chat, Log Book, Finance, Documents, Meetings.
- No em dashes in UI copy. Sentence case everywhere in Standard (FUI uppercases labels through CSS, never in the text).
- Do not add Material Design, Material icons or component libraries that impose their own look.
