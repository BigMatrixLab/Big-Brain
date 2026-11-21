# Build brief: porting the approved Standard redesign into the app

Shared rules for every builder. Read this whole file first.

## What you are doing

Turn the approved mockups in this folder into the real app, for the **Standard theme only**. The decisions are in `DECISIONS.md` (read it; it overrides the mockups where they differ, for example donut Option B, date field Option B, week rail and empty state kept as they are now).

## FUI must not change by a single pixel (owner: non-negotiable)

- Never edit anything under `packages/design-system/themes/fui/`, `packages/hud-kit/`, or FUI rules anywhere.
- Every markup change must render exactly as before in FUI:
  - Prefer restyling existing markup from Standard CSS only (grid areas, order, pseudo-elements, hiding with CSS).
  - New elements Standard needs get the `fui:hidden` utility so FUI never shows them and its layout does not move.
  - When the old structure must go away in Standard, hide it with `standard:hidden` and keep it for FUI.
  - Never remove or rename a class or attribute that FUI CSS uses. Check `packages/design-system/themes/fui/components.css` before touching a class.
- Never branch on the theme in TypeScript (no `if (theme === ...)`). Use CSS, `standard:` and `fui:` variants only.
- A pixel comparison of 26 FUI screens runs at the end (`tests/e2e/specs/zz-fui-parity.spec.ts`). Any difference fails the whole redesign.

## Where your CSS goes

- Your Standard CSS goes ONLY in your own file in `packages/design-system/themes/standard/v4/` (named in your task). Plain selectors, no `.v4` prefix (the mockups scoped everything under `.v4`; drop that).
- `v4/base.css` already defines shared tokens: `--glass`, `--glass-strong`, `--glass-blur`, `--glass-edge`, `--glass-shadow`, `--ambient`, `--canvas`, `--thumb`, `--ease-out`, `--ink-glass`, `--rail*`, and the helpers `.bb-glass` and `.bb-glass--strong`. The body already sits on `--ambient`. Do not redefine these; do not edit `base.css`, `components.css`, `tokens.json` or another builder's file. If you need a shared token, say so in your report.
- Tokens also available: `--ink`, `--on-ink`, `--ink-muted`, `--ink-raised`, `--ink-line`, `--warning`, `--warning-soft`, `--hover`, `--press`, `--hairline`, `--lane`, `--dur`, `--dur-slide`, `--ease`, plus all earlier tokens.
- Files load in this order: base, shell, nav, charts, cards, forms, overlays, after `components.css`. Later files win at equal specificity.
- After every CSS change run `node apps/web/scripts/sync-themes.mjs` (copies the theme into the app; the dev server picks it up on reload).
- Glass only where something floats over content (popovers, menus, sheets, toolbars, docks, tooltips). Content panels stay solid. Respect `prefers-reduced-transparency` (base.css already turns the glass tokens solid) and `prefers-reduced-motion` (opacity only).

## Code rules (from CLAUDE.md and .claude/rules)

- Read a file before editing it. Match its style, quotes, indentation, line endings.
- No TSX or TS file over 500 lines (600 is the hard ceiling). Split by responsibility when you would cross it. Existing files already over: leave them, do not refactor unprompted.
- Tokens only in TSX: no hex colours, raw radii, raw shadows or font names. Use the Tailwind token utilities or bb- classes.
- Icons: Lucide only, names from `packages/design-system/icons/icons.json`. Icon-only buttons need `aria-label` and a tooltip.
- No em dashes anywhere. Sentence case. Labels verb plus noun. Status always icon plus word plus colour.
- Keep every role, accessible name, label and visible string that the tests use. Before changing or duplicating any visible text, grep `tests/e2e/specs` and `apps/web/src/**/*.test.tsx` for it. Two elements with the same text (even one hidden) can break Playwright's strict locators, so avoid duplicating tested text; if you must, say so in your report.
- Targets 24px minimum, 44px on touch. Visible focus ring on everything.

## How to check your work

- Dev server: web http://localhost:3000, API http://localhost:8787 (already running; never start, stop or kill servers or processes).
- Sign in on the dev server as `tanvir@big-matrix.com` (Superadmin). Password: the line inside the fenced code block under "## Password" in `CREDENTIALS.md` (parse it: `creds.split("## Password")[1].split("```")[1].trim()`). 2FA code `123456`. After sign-in the URL goes to `/sign-in/verify/`; type the code there. Five wrong passwords lock the account for 15 minutes, so parse it exactly. Members without 2FA: `misbah@big-matrix.com`.
- Theme and mode: before the first navigation, `page.addInitScript(() => { localStorage.setItem("bb.theme", "standard"); localStorage.setItem("bb.mode", "dark"); })` (or "light", or "fui").
- Write any temporary Playwright script in the repo root with a unique name (for example `.shell.tmp.mjs`), `import { chromium } from "@playwright/test"`, and run it with `export MSYS_NO_PATHCONV=1` first. Delete it when done.
- Screenshot every screen you changed in Standard light and dark at 1440 and 390 wide, and LOOK at them. Also screenshot the same screens in FUI and compare them with how they looked before your change (take a "before" FUI shot first). Save screenshots to `C:\Users\mkhan\AppData\Local\Temp\claude\3408eeca4246e2d0\3a8dbc09-61aa-4a9a-8b40-cffdc928b660\scratchpad\build\<your-name>\`.
- Run `pnpm -s typecheck` and the unit tests of the packages you touched (`pnpm -s --filter <package> test`). Fix what you broke. If a test failed before your change, say so.
- Do NOT run `pnpm build`, `pnpm e2e`, `pnpm check` or Playwright test suites: several builders work at once and builds collide. The lead runs those afterwards.
- Do not commit, stash, reset or checkout anything in git.

## Report back

Short: files changed, what each component now does, anything you could not do or deferred, any visible text or accessible name you changed or duplicated, any token you need added to base.css, and whether FUI looked identical in your before and after shots.
