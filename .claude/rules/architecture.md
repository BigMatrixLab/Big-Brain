# Architecture

See `docs/05-architecture/README.md` for the full picture.

- Three deployables: `apps/web` (static frontend), `apps/api` (Hono Worker + chat Durable Objects), `apps/worker` (Cron Triggers).
- `apps/web` talks only to `apps/api` over HTTPS and WebSocket. It never reads D1 or R2 directly, except uploading or downloading through short-lived signed R2 URLs issued by the API.
- `apps/worker` shares data access code with `apps/api` through `packages/`, never by importing from another app.
- Each module lives in a folder with the same name in `apps/web/src/modules` and `apps/api/src/modules`. A module may call another module only through that module's exported service functions, not its tables.
- Shared types, constants and Zod schemas live in `packages/types`, `packages/shared` and `packages/validation`. The API and the web app use the same schemas.
- Chat messages live in Durable Objects; everything else lives in D1 (see decision 0006).
