# Leave

Leave requests, balances, the team calendar, holidays and leave types. Plan: `docs/01-product/leave-plan.md`. Decision: `docs/17-decisions/0017-leave-management.md`. Endpoints: `docs/07-api/README.md`, "Leave". Tables: `docs/08-database/README.md`, "Leave".

- `service.ts`: the rules (balances, `evaluateRequest`) and the one function other modules call, `fullyOnLeaveWeeks()` (the Log Book uses it; it never reads leave tables).
- `queries.ts`: rows to API shapes, the calendar (redacted for everyone but Superadmins and the person).
- `routes.ts`: ask, withdraw, cancel, read, attachment access. `routes-decide.ts`: approve, decline, record. `routes-admin.ts`: types, holidays, adjustments, eligibility.
- `write.ts`: reference checks, history rows, notifications. `seed.ts`: demo data shared with the api-client mock (`packages/api-client/src/modules/leave-fixtures.ts`).
- Days are Dhaka day keys, amounts integer half days; counting is `countLeaveHalfDays()` in `packages/shared`.
