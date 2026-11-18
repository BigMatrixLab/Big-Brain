# End-to-end tests

Playwright tests for the critical flows in `.claude/rules/testing.md`. They drive the static export of `apps/web` (`apps/web/out`) in Chromium. The app runs on the in-browser mock API, so no Worker, D1 or network is needed.

## Run

```sh
pnpm e2e          # builds apps/web, then runs every spec
pnpm e2e:only     # runs the specs against the current apps/web/out
pnpm e2e:only --project=desktop specs/chat.spec.ts   # one project, one file
```

Playwright starts `serve.mjs`, a small Node static server on port 4791 (`E2E_PORT` changes it). Like Cloudflare, it serves `dir/index.html` for folder paths and `404.html` with status 404 for anything missing. Locally an already running server is reused.

`@playwright/test` is pinned to the Playwright version installed on the machine (1.63.0), so it finds the installed Chromium. If the versions ever differ, either install the matching browser (`npx playwright install chromium`) or point `launchOptions.executablePath` at the installed one.

Two projects:

| Project | Viewport | Runs |
| --- | --- | --- |
| `desktop` | 1280 x 800 | every spec |
| `phone` | 390 x 844, touch | tests tagged `@phone` |

Traces, screenshots and videos are off. On a failure Playwright writes `test-results/<test>/error-context.md` with the page's accessibility tree, which is usually enough to see what went wrong. `test-results/` and `playwright-report/` are ignored by git.

## How the specs set up state

The mock's data lives in memory and resets on every full page load. So a flow sets its starting state before the first load and then stays within client-side navigation.

Helpers in `fixtures.ts`:

| Helper | What it does |
| --- | --- |
| `setMock(page, { viewerId, scenario, delayMs })` | Writes `localStorage` `bb.mock` before the first load. Every test starts as Tanvir (Superadmin), normal data, no delay. |
| `setTheme(page, theme, mode)` | Writes `bb.theme` and `bb.mode`, which the theme bootstrap reads before first paint. |
| `setSignedOut(page)` | Starts signed out (`bb.mock.session = "signed-out"`); the mock is signed in by default. |
| `signIn(page, email, { code })` | Signs in through `/sign-in/` (and the 2FA step) and waits for the app shell. |
| `typeCode(page, code, group?)` | Types a 6-digit code into a CodeInput. |
| `switchViewer(page, /Name/)` | Switches the signed-in person through Help > Mock data panel, without reloading. |
| `softNavigate(page, path)` | Client-side navigation through `window.next.router`, for a page the current screen does not link to. |
| `people`, `credentials` | Fixture ids and the mock credentials (password `correct-horse-battery`, code `123456`). |

Each helper runs only on the tab's first load, so a `page.reload()` keeps whatever the app changed (a saved theme, for example). The browser clock is real: the mock's Log Book has its own fixture clock (Wed 18 Nov 2026) and other fixtures are relative to now.

Locators use roles, labels and visible text, never CSS classes. When the app animates focus (a card picked up, a new Log Book line), the specs wait for the focus or `aria-` state before pressing the next key instead of sleeping.

## Specs

| File | Covers |
| --- | --- |
| `invite.spec.ts` | Invite link: password rules, profile, skip 2FA, land on Home. Expired invite. |
| `sign-in-2fa.spec.ts` | Wrong password, right password, code `123456`, the missing Log Book prompt after a fresh sign-in. Wrong code. The 2FA reminder for a Member without 2FA. |
| `two-factor-setup.spec.ts` | Settings 2FA setup: QR code, wrong then right code, ten recovery codes, the "I have saved these codes" check. |
| `projects.spec.ts` | Admin creates a project (lead and member rules), adds a card, moves it a lane over with Space and the arrow keys. A Member sees only their projects. |
| `chat.spec.ts` | Send with Enter, react from the message's action bar, reply in a thread. On phones the action bar opens with a tap. |
| `logbook.spec.ts` | Member writes three bullets with Enter and Backspace and submits. A missing past week is marked Late. The CEO is exempt and goes to the team grid. |
| `expense-request.spec.ts` | Misbah (Member) sends a request with a receipt; Tanvir (Superadmin) approves and marks it paid; Misbah sees Paid. One page session, viewer switched through the mock panel. |
| `issue-document.spec.ts` | Admin issues an employment certificate through all five steps, then checks its reference on `/verify` (holder shown as initials only). Unknown reference. |
| `permissions.spec.ts` | Member gets the no-access state on `/dashboard/`, `/finance/`, `/people/roles/`, `/audit/` and on a project they are not in; hidden nav items. Admin dashboard has no finance; Superadmin's has. |
| `states.spec.ts` | Projects, Expense requests and Notifications in the Empty lists and Server error scenarios: empty state with an action, error with Retry. Switching back to normal data. |
| `theme.spec.ts` | Settings > Appearance: Dark mode, then FUI sets `data-theme="fui"` and enables only FUI's stylesheets; survives a reload. Saved themes apply on first load. |
| `accessibility.spec.ts` | Every page in `routes.ts` (record pages with a fixture id) and the public pages: exactly one `h1`, no element with a click handler and no accessible name, and no horizontal scroll at 390px (phone project). |
| `home-cards.spec.ts` | Misbah adds a card on the Scriptor board, assigns herself and sets it due tomorrow; after client-side navigation Home's My cards lists it (SCR-46). |
| `toast-placement.spec.ts` | A toast sits below the toolbar and clear of its Help button at 1280px, and above the tab bar at 390px; Undo stays outside the announced text. |

## Adding a spec

- One file per flow in `specs/`. Import `test`, `expect` and helpers from `../fixtures`.
- Keep tests independent: set the viewer and scenario with `setMock` at the start, never rely on another test.
- Tag a test `@phone` in its title to run it at 390px too.
- If a flow needs a page the app does not link to, use `softNavigate`, not `page.goto`, or the mock data resets.
