# Leave management: plan

Status: approved to build, 30 Nov 2026. Replaces "Leave and attendance" in "Out of Scope" for leave only; attendance (clock in and out) stays out.

## Goal

Everyone asks for leave in Big Brain instead of by message. Superadmins approve or decline it. Everyone can see who is off and when, and each person sees how many days they have left of each type.

## Rules (defaults, all changeable by a Superadmin)

- **Work week:** Sunday to Thursday (Asia/Dhaka). Friday and Saturday are the weekend. Leave counts **working days only**: weekends and company holidays inside a request are not counted.
- **Leave year:** 1 January to 31 December, Dhaka time. A request that crosses 31 December is split by year for counting.
- **Leave types and yearly days** (Bangladesh Labour Act as the starting point):

| Type | Days a year | Notes |
| --- | --- | --- |
| Casual | 10 | |
| Sick | 14 | A medical note can be attached; needed (not enforced) for more than 2 days |
| Annual | 15 | |
| Maternity | 112 | Shown only to people a Superadmin marks eligible; calendar days, not working days |
| Unpaid | No limit | |

- Superadmins add, rename, change days or retire (never delete) a type.
- **Half days:** a single-day request can be a morning or afternoon half day (0.5 day). Days are stored as an integer number of **half days** (no floats), shown as "1.5 days".
- **Balance** per person, type and year = yearly days + Superadmin adjustments − approved days. Pending days are shown separately ("2 pending"). No carry-over in the first version.
- A request may go over the balance only for Unpaid; any other type that goes over is refused with how many days are left.
- **Holidays:** Superadmins keep a list of company holidays per year (date, name, Company, Lab or both). A first list for 2026 and 2027 is seeded as editable sample data.
- **Overlap:** a person cannot have two pending or approved requests on the same day.

## Flow

1. **Request:** type, first day, last day (or one day with Full, Morning or Afternoon), reason (required, 3 to 500 characters), optional attachment (PDF or image, 10 MB, private file), optional cover person. The form shows the working days it will use and the balance after.
2. **Pending:** Superadmins get an in-app notification, an email and a push ("Nadia Karim asked for 2 days of casual leave"). The person can **withdraw** a pending request (Undo).
3. **Decide:** a Superadmin **approves** or **declines with a reason**. The person is notified. A Superadmin cannot approve their own request; another Superadmin must (if only one exists, they can, and it is audited as self-approved).
4. **Cancel after approval:** before the first day the person cancels it themselves; from the first day on, only a Superadmin can cancel it (days return to the balance). Nothing is deleted; every change writes history.
5. **Superadmins can also record leave for someone** (approved at once), for leave taken without asking first.

## Who sees what

| | Member, Admin | Superadmin |
| --- | --- | --- |
| Ask, withdraw, cancel own leave; own balances and history | Yes | Yes |
| Team calendar: who is off and when | Yes, as "On leave" only | Yes, with type and reason |
| Approve, decline, record, cancel anyone's | No | Yes |
| Types, yearly days, adjustments, holidays | No | Yes |

Sick and maternity reasons and attachments are only for the person and Superadmins. Viewing someone else's attachment is audited.

## Screens (Standard and FUI, desktop and phone)

- **Leave** in the sidebar (between Log Book and Finance), page `/leave/` with tabs:
  - **My leave:** balance cards per type (left, used, pending), **Ask for leave** (the one Solid button), my requests with status (icon and word), withdraw or cancel.
  - **Team calendar:** month view of who is off; today's "Off today" list at the top; filter All, Company, Lab follows the top bar.
  - **Requests** (Superadmin): pending first with Approve and Decline, then decided; each opens a side sheet with the person's balances and overlapping leave of others.
  - **Settings** (Superadmin): leave types, holidays, and balance adjustments per person (with a required note).
- **Elsewhere:** Home shows "Off today" (names only). A person on approved leave shows an "On leave" tag on their People profile.

## Connections to existing features

- **Log Book:** a week whose working days are all approved leave or holidays is not marked late or missing, and gets no Friday reminder. Partial weeks are unchanged.
- **Notifications:** new kinds `leave_requested`, `leave_decided`, `leave_cancelled`, with a "Leave" row in notification settings.
- **Audit:** approve, decline, cancel by a Superadmin, record for someone, balance adjustments, type and holiday changes, viewing someone else's attachment.

## Data (D1, migration 0010)

- `leave_types`: id, name, code, yearly_half_days (null = no limit), counts (`working_days` or `calendar_days`), needs_eligibility, requires_note_over_days, position, retired_at, stamps.
- `leave_requests`: id, user_id, type_id, start_on, end_on (day keys), part (`full`, `am`, `pm`), half_days, reason, attachment_file_id, cover_user_id, status (`pending`, `approved`, `declined`, `withdrawn`, `cancelled`), decided_by, decided_at, decision_note, recorded_by, stamps, soft delete.
- `leave_request_history`: id, request_id, action, old_value, new_value, changed_by, changed_at.
- `leave_adjustments`: id, user_id, type_id, year, half_days (+ or −), note, created_by, created_at.
- `leave_eligibility`: user_id, type_id, granted_by, granted_at.
- `holidays`: id, day (day key), name, entity_scope (`solutions`, `lab`, null = both), stamps, soft delete.
- Balances are computed, not stored: at most a few queries per page, inside the 50-query limit.

## API (`/api/v1/leave/*`, all checked on the server)

- `GET /leave/me` balances for a year and my requests. `GET /leave/calendar?from&to&entity` who is off (redacted for non-Superadmins).
- `POST /leave/requests`, `POST /leave/requests/:id/withdraw`, `POST /leave/requests/:id/cancel`.
- Superadmin: `GET /leave/requests?status`, `POST /leave/requests/:id/approve`, `POST /leave/requests/:id/decline`, `POST /leave/records` (record for someone), `GET/POST/PATCH /leave/types`, `GET/POST/PATCH/DELETE(soft) /leave/holidays`, `POST /leave/adjustments`, `PUT /leave/eligibility`.
- `GET /leave/preview?typeId&start&end&part` returns working days and balance after, for the form.
- Shared Zod schemas in `packages/validation`, types in `packages/types`, day counting in `packages/shared` (one function used by API, mock and web).

## Build order (Opus plans and reviews; Sonnet writes the code)

1. **Shared and data:** types, validation, `countLeaveHalfDays()` in shared with tests, schema and migration 0010 with seed (types, sample holidays, a few demo requests).
2. **API module** `apps/api/src/modules/leave`: routes, permissions, notifications, audit, Log Book exemption, tests for Member, Admin, Superadmin and a person outside.
3. **api-client:** http and mock with the same rules, mock tests.
4. **Web module** `apps/web/src/modules/leave`: the four tabs, request form, side sheet, Home "Off today", People tag, notification kinds, nav.
5. **Checks:** typecheck, unit, API and e2e (ask, approve, see on calendar, decline, withdraw, balance), Chromium screenshots desktop and phone in Standard light, dark and FUI.
6. **Docs:** feature plan, API, database, decision 0017, CHANGELOG.

## Not in this version

Attendance and clock in or out; carry-over of unused days; accrual by days worked; leave encashment and payroll deductions (payroll is not on main); approval by project leads; calendar sync of leave.
