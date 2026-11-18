# Web

The frontend: Next.js App Router built as a static export (decision 0004), Tailwind v4 on the design-system tokens, Lucide icons. Code is organised by module under `src/modules/`, with shared UI and helpers in `src/shared/`.

## Run it

```sh
pnpm install
pnpm dev            # from the repo root, or: pnpm --filter @big-brain/web dev
pnpm build          # static files in apps/web/out
pnpm test           # Vitest
```

Without `NEXT_PUBLIC_API_URL` the app runs on mock data from `@big-brain/api-client`. Use the mock switch (Normal, Empty, Error) to check each page's states.

## Themes

- `scripts/sync-themes.mjs` copies each theme's `tokens.css` into `public/themes/` before `dev` and `build`. The copies are git-ignored; edit `packages/design-system` instead.
- `src/app/layout.tsx` puts both stylesheets in `<head>`. The inline script from `src/shared/theme/appearance.ts` runs before first paint: it reads `bb.theme` and `bb.mode` from `localStorage`, sets `data-theme` and `data-mode` on `<html>`, and disables the inactive theme's stylesheet.
- `ThemeProvider` and `useAppearance()` change the theme at runtime without a reload.
- Fonts are self-hosted through `@fontsource`, so the app works offline as a PWA.
