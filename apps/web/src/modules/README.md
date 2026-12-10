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

## The app shell

Every page in `src/app/(app)/` renders inside the shell (`src/shell/`): sidebar (tab bar on phones), toolbar, command menu, notification panel, toasts and the sign-in prompts. The shell loads the viewer first, so `useViewer()` always has a person. Pages need no providers of their own.

**Page header.** Start every page with `PageHeader`. It renders the h1, an optional description and the page's actions, and sets the toolbar title and the browser tab ("Projects · Big-Matrix Ops").

```tsx
import { PageHeader } from "@/shell/page-header";

<PageHeader
  title="Scriptor"
  breadcrumbs={[{ label: "Projects", href: routes.projects }]}
  description="Company · 6 members"
  actions={<Button variant="solid" icon={Plus}>New card</Button>}
/>
```

- `navTitle` sets a shorter toolbar title when `title` is long or not text (Home shows a greeting, the toolbar says "Home").
- `compact` is for full-height pages (Chat, Board): the h1 is screen-reader only and `actions` move into the toolbar.
- `usePageTitle(title, { breadcrumbs })` sets the titles without rendering anything (system pages).

**States.** From `@/shell/states`:

```tsx
const projects = useResource(() => api.projects.list(), []);
if (projects.status === "loading") return <PageSkeleton label="Loading projects" />;
if (projects.status === "error") return <PageError error={projects.error} onRetry={projects.reload} />;
```

- `PageSkeleton` is a generic loading layout; draw a closer skeleton when the page has one.
- `PageError` shows what happened and Retry. A `forbidden` error shows `NoAccess`; `not_found` offers Go to Home.
- `NoAccess` is the lock state ("You do not have access to this page"). `/no-access/` renders it as a page.
- Lists keep their own empty states (`EmptyState` from `@big-brain/ui`).

**Who may open a page.** Wrap pages limited to a level:

```tsx
export default function TeamLogBookPage() {
  return (
    <RequireLevel level="admin">
      <TeamLogBook />
    </RequireLevel>
  );
}
```

`fallback={null}` hides a section instead of showing the no-access state. Hiding is a courtesy; the API checks every request.

**Entity filter.** Admins and Superadmins get All, Company and Lab in the toolbar, remembered in the browser. Pages that filter by entity read it and pass it to the API; for Members it is always `"all"`.

```tsx
import { useEntityFilter } from "@/shell/entity-filter";
const { entity } = useEntityFilter();
const dashboard = useResource(() => api.dashboard.get({ entity }), [entity]);
```

**Toasts.** `useToast()` from `@big-brain/ui` works anywhere inside the shell.

**Shortcuts.** Ctrl/Cmd+K and `/` open the command menu, `?` lists shortcuts, `g h`, `g p`, `g c`, `g l` go to Home, Projects, Chat and Log Book. Single-key shortcuts never fire while typing. A page that binds its own single keys (such as N for a new card) must also skip typing targets and open dialogs.

**Sign-in prompts.** After a fresh sign-in, the sign-in page calls `markFreshSignIn()` from `@/shell/sign-in-prompts`; the shell then shows the 2FA reminder and the missing Log Book weeks once. Admins and Superadmins without 2FA get a blocking prompt on every page except `routes.setup2fa`. The mock panel has "Simulate fresh sign-in". The same queue also shows the device reminders on every page load (not only after a sign-in): "Add to Home Screen" on a phone that has not installed the app, then "Turn on notifications" until push is on (`shell/device-prompts.tsx`, rule in `shared/pwa/device.ts`).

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
