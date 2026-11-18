# Coding Standards

- TypeScript in strict mode everywhere. No `any` without a comment explaining why.
- File and folder names: `kebab-case`. React components: `PascalCase`. Functions and variables: `camelCase`. Database tables and columns: `snake_case`.
- Validate every external input with a Zod schema from `packages/validation`.
- Money is an integer number of poisha (`amount_poisha`). Format to taka only for display.
- Dates and times are stored in UTC (ISO 8601 or Unix ms). Business rules that mention a day or time (Log Book week, Friday 10:00) are computed in Asia/Dhaka.
- IDs are random strings (UUIDv7 or ULID), never sequential numbers exposed to users. Human-facing numbers (document reference numbers) are separate fields.
- No em dashes in UI copy or docs.
- Keep functions small and side effects obvious. Prefer clear names over comments.
- Pull requests stay within one module where possible.
