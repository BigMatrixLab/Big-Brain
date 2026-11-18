# Modules

One folder per product module, matching `apps/api/src/modules` (see `.claude/rules/architecture.md`):
`auth`, `home`, `dashboards`, `projects`, `chat`, `meetings`, `logbook`, `finance`, `documents`, `notifications`, `settings`, `people` (with roles), `audit`, `system`.

## Layout of a module

```
src/modules/<module>/
  pages/<page-name>-page.tsx   one component per route, "use client"
  components/                   pieces used only by this module
  lib/                          pure helpers (with *.test.ts next to them)
```

Routes stay thin: `src/app/(app)/<route>/page.tsx` only renders the module's page component. Pages inside the app shell live in the `(app)` route group; sign-in, invite, verify and other pages without the shell live in `(public)`.

## Rules for every page

- Data comes from `api` (`@/shared/api/client`) through `useResource` and `useAction` (`@/shared/data/use-resource`). Never call `fetch`.
- Every list and table has loading (skeleton), empty (icon, title, one line, action) and error (what happened, Retry) states. Use the mock panel to check them: Normal, Empty lists, Server error, and a 1.5 s delay.
- Check who may see what with `useViewer()` (`@/shared/session/viewer`). Hide what a person may not do, and show the no-access state for a page they may not open. The mock API also enforces levels, like the real one.
- Record pages read their id with `useSearchParams()` (for example `/projects/board/?id=...`). Links come from `routes` in `@/shared/nav/routes`.
- Components come from `@big-brain/ui`. Page layout uses Tailwind token utilities. No hex colours, raw radii or font names.
- Money from integer poisha with `formatTaka`; dates with `formatDate` and friends from `@big-brain/shared` (Dhaka time).
- One Solid button per view. Labels are verb plus noun. Prefer Undo (toast) to confirmations.
- Works at 1280px and 390px wide, in Standard light, Standard dark and FUI, and with the keyboard alone.
- No em dashes in copy. Sentence case.
