# Big Brain

The company brain for **Big-Matrix Solutions** and **Big-Matrix R&D Lab**: one invite-only platform for people, projects, chat, weekly logs, finance and official documents.

## Modules

1. Accounts & Security
2. Roles & Permissions
3. Projects (Trello-style)
4. Meetings
5. Chat (Slack-style)
6. Log Book
7. Finance
8. Document Hub
9. Entity Dashboards
10. Notifications

## Documentation

- [Hand-off](HANDOFF.md): start here if you are building the app.
- [Feature plan](docs/01-product/feature-plan.md): every module, rule and decision agreed so far.
- [Design](docs/04-design/README.md): the Standard and FUI themes, tokens and component guidelines.
- [Docs index](docs/README.md)
- [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## Project structure

```
big-brain/
├── apps/
│   ├── web/              Frontend (browser app with push)
│   │   └── src/          modules/, shared/, layouts/, styles/
│   ├── api/              Backend
│   │   └── src/          modules/, common/ (permissions, audit, errors), config/
│   └── worker/           Scheduled and background jobs
├── packages/             ui, design-system, config, types, utils, api-client,
│                         validation, shared, document-templates
├── database/             migrations, seeds, schemas, diagrams, scripts
├── docs/                 00-project-overview ... 19-archive
├── brand/                Big Brain's own brand assets
├── design/               UI design work
├── infrastructure/       docker, kubernetes, terraform, cloudflare, monitoring,
│                         networking, environments
├── tests/                unit, integration, e2e, performance, security,
│                         accessibility, fixtures, test-data
├── scripts/              development, build, deployment, database,
│                         maintenance, utilities
├── assets/               images, videos, fonts, documents, miscellaneous
├── config/               development, staging, production, shared
├── tools/                generators, cli, development, internal
├── .claude/              CLAUDE.md, settings, rules, agents, skills, commands
└── .github/              workflows, issue templates, PR template, CODEOWNERS
```

Modules (same names in `apps/web/src/modules` and `apps/api/src/modules`): `auth`, `roles`, `projects`, `meetings`, `chat`, `logbook`, `finance`, `documents`, `dashboards`, `notifications`.

## Tech stack

TypeScript on Cloudflare's free plan: Next.js (static export) + Tailwind for the web app, Hono on Workers for the API, D1 with Drizzle, R2 for files, Durable Objects for live chat, Cron Triggers for scheduled jobs, Better Auth, Brevo for email and Web Push. Details and reasons: [decision 0001](docs/17-decisions/0001-tech-stack.md).

## Running it

Needs Node 22 and pnpm 10.

```sh
pnpm install
pnpm dev        # web app on http://localhost:3000, on mock data
pnpm test       # unit tests (Vitest)
pnpm typecheck
pnpm build      # static export in apps/web/out
```

Sign in with any mock person, for example `misbah@big-matrix.com` and `correct-horse-battery`. The Mock data panel (Help menu) switches theme, data scenario and who is signed in. More in [HANDOFF.md](HANDOFF.md).

## Status

The frontend is complete on mock data: every page in both themes, at desktop and phone widths. The API (`apps/api`) and scheduled jobs (`apps/worker`) are next. See [HANDOFF.md](HANDOFF.md).
