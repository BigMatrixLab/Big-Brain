# fund-tracker

Fund tracker: funding calls on a board (Found, Applying, Applied, Approved, Rejected). Approving a call opens its fund through the finance service `createFundStatements`, in the same batch. Superadmins, and the Members and Admins a Superadmin gives it to (`access.ts`, routes in `routes-access.ts`); approving and choosing who has access stay with Superadmins.

- `routes-detail.ts`: the detail panel (files and history in words) and file attach, remove and restore. Files use owner module `fund_call`.
- `jobs.ts`: the `fund-deadlines` job (every 5 minutes from `apps/worker`, sends between 09:00 and 10:00 Dhaka, or any time with `?force=1`).
