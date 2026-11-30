# 0017. Leave is its own module and counts half days

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

People asked for leave by message. Superadmins need one place to approve it, everyone needs to see who is off, and the Log Book must not call a week on leave late or missing. The plan is in `docs/01-product/leave-plan.md`. Modules may not read each other's tables.

## Decision

- Leave is its own module (`leave`) with six tables: `leave_types`, `leave_requests`, `leave_request_history`, `leave_adjustments`, `leave_eligibility` and `holidays` (migration `0010_leave`).
- Days are stored as **integer half days** (1 day = 2), never floats, and shown as "1.5 days". Day counting is one function, `countLeaveHalfDays()` in `packages/shared`, used by the API, the mock and the web form. The work week is Sunday to Thursday; weekends and the company holidays that apply to the person (their entities) are not counted. Maternity counts calendar days.
- **Balances are computed, not stored:** yearly days + Superadmin adjustments - approved days for each person, type and calendar year, with pending days shown apart. A request that crosses 31 December counts toward each year by its days in that year. A request may go over the balance only for Unpaid; approving checks the balance again.
- Superadmins decide. A Superadmin cannot approve their own request unless they are the only active Superadmin, in which case it is audited as self-approved. A person cancels approved leave before it starts; after that only a Superadmin can. Superadmins can also record leave taken without asking, approved at once.
- The team calendar shows everyone "On leave" only; Superadmins (and the person) also see the type, reason and pending requests. Attachments are private files (owner module `leave`, 10 MB): the person and Superadmins read them, and a Superadmin opening someone else's is audited.
- **Log Book:** the Log Book does not read leave tables. It calls the leave module's exported `fullyOnLeaveWeeks(db, userIds, weekIds)`. A week whose Sunday to Thursday days are all approved full-day leave or holidays is never Late or Missing, and gets no reminder. With nothing submitted it reads `exempt`; no new Log Book status was added.
- Nothing is hard-deleted: requests change status, types are retired, holidays are soft-deleted. Approve, decline, Superadmin cancel, record, adjustments, type, holiday and eligibility changes, and viewing someone else's attachment write to the audit log.

## Consequences

- Balances cost 5 or 6 queries per person and year; the Log Book exemption adds 3 queries to each Log Book read. All stay inside the 50-query limit.
- Editing the holiday list changes the working-day count of cross-year requests (they are recounted per year) but not the saved `half_days` of requests inside one year.
- Attendance (clock in and out), carry-over, accrual, encashment and payroll deductions stay out of this version.
