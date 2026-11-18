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

- [Feature plan](docs/feature-plan.md): every module, rule and decision agreed so far.

## Project structure

```
big-brain/
├── apps/
│   ├── web/                 Frontend (browser app with push)
│   │   └── src/
│   │       ├── modules/     One folder per module
│   │       ├── shared/      Shared components, hooks, utils
│   │       ├── layouts/
│   │       └── styles/
│   ├── api/                 Backend
│   │   ├── src/
│   │   │   ├── modules/     One folder per module
│   │   │   ├── common/      Permissions, audit log, errors
│   │   │   └── config/
│   │   └── database/        Migrations and seeds
│   └── worker/              Scheduled and background jobs
├── packages/
│   ├── shared/              Shared types and constants
│   └── document-templates/  Letterheads per entity + document layouts
├── docs/                    Feature plan, decisions, architecture, API
├── infra/                   Docker and backups
├── scripts/                 Developer helper scripts
├── tests/e2e/               End-to-end tests
└── .github/                 PR template and CI workflows
```

Modules (same names in `web` and `api`): `auth`, `roles`, `projects`, `meetings`, `chat`, `logbook`, `finance`, `documents`, `dashboards`, `notifications`.

## Status

Planning. The tech stack has not been chosen yet.
