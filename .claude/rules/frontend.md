# Frontend

Rules for `apps/web`.

- Next.js App Router, built with `output: "export"`. No Server Actions, no server components that fetch data, no `next/image` optimization (decision 0004).
- Code is organised by module in `src/modules/<module>`; shared UI in `src/shared` and `packages/ui`.
- Styling: Tailwind CSS with our own components. Do not use Material Design or libraries that impose it.
- Data fetching goes through `packages/api-client`. Never hard-code API URLs.
- Hide what a user may not do, but never rely on hiding: the API enforces every permission.
- Accessibility: every interactive element is keyboard reachable, has a visible focus state and an accessible name. Colour is never the only signal (role colours also show a text badge).
- Role colours come from the API, not hard-coded.
- PDFs are rendered in the browser from `packages/document-templates` (decision 0005).
- The app is an installable PWA with a service worker for Web Push.
