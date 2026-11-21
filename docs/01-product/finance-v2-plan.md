# Finance v2 and the end of the Documents page: plan

Status: approved, in progress. Written 2026-11-21. Source format: the owner's sheet "Big-Matrix R&D Lab Fund Expanses" (tabs Grant - Template, Grant - Dummy, Overview).

The Standard redesign is paused (owner's lead). Mockups stay in `design/components/standard/_redesign/`.

## 1. What changes, in short

- Finance follows the sheet: each **fund** has a header card (project, PI, RAs, duration, award ID, status), a **category summary** (spent and share per category) and an **expense register**. The Finance overview becomes the sheet's **portfolio** view.
- Each fund is marked **Lab grant** or **Company fund**. The sheet is the Lab grant format; a Company fund uses the same register without the grant-only fields.
- Superadmins get a **View payroll** button: one table of every employee's salary for a month, where they mark each salary paid and generate the payslip on the right entity's letterhead (the existing payslip layout in `packages/document-templates`, built from the Lab and Solutions design systems).
- The **Documents page goes away**. Each document type moves to where it belongs: payslips and funder reports in Finance, certificates and letters for current staff on the person's profile, offer and appointment letters in the invite flow. The public QR check page (`/verify`) stays.

## 2. Fund sheet (from "Grant - Template" and "Grant - Dummy")

**Header card, left**
- Project title (links to the Big Brain project when there is one)
- Principal investigator (PI): a person in Big Brain, or a name for an outside PI
- Assigned RAs: any number of people (the sheet has two slots; Big Brain allows a list)
- Project duration: start and end date
- Grant award ID
- Fund kind: Lab grant or Company fund (badge). Company funds hide PI, RAs and award ID.

**Header card, right (computed)**
- Total award amount
- Total spent
- Remaining balance
- Budget utilisation (spent as a share of the award)
- Status: Planned, Active, Closed (set by a Superadmin; Active and Planned also follow the dates)

**Category summary**
- One row per expense category with total spent and share of total, and a total row.
- Default categories for a Lab grant: RA salary, Equipment, Data collection, Transportation, Others. A Superadmin can add, rename or remove categories per fund (these are today's budget heads; the allocated amount per category stays optional so the over-spend warning still works where a funder sets limits).

**Expense register**
- Columns: Expense ID, Date, Category, Description, Vendor or payee, Amount, Receipt, Status.
- Expense ID is generated per fund with a short fund code: `EXP-HT-001`, `EXP-HT-002` (the fund code is set when the fund is created, for example HT for HealthTech).
- Receipt: the uploaded file, with its reference shown as `RCP-2001` style (generated, or typed when it comes from paper).
- Status: Planned, Pending, Approved (and Void, kept from today's rules: nothing is deleted).
- Total expenses disbursed at the foot.
- Approved expense requests land here automatically with status Approved, as today.

## 3. Finance overview (from "Overview")

- **Key figures:** total grant awards, total expenses, remaining balance, portfolio burn rate, active projects, pending approvals (each with its one-line caption from the sheet: "Across all awards", "Cumulative incurred", and so on).
- **Master funding portfolio:** one row per fund with project, PI, RAs, duration, total award, total spent, remaining, % burned, status, and a total row. Filter by kind (Lab grant, Company fund) and status.
- **Expense breakdown by category:** categories as rows, one column per fund, a portfolio total column and the share of total.
- Export: the fund sheet and the overview as Excel (.xlsx, matching the sheet's layout) and PDF (rendered in the browser, decision 0005).

## 4. Payroll (new, Superadmin only)

- A **View payroll** button on the Finance overview opens `/finance/payroll?month=2026-11`.
- Table, one row per active employee: name and role, entity, monthly salary, paid from (fund and category, optional), status (Not paid, Paid on date), payslip.
- Actions per row: **Mark paid** (date, method, optional note; records the salary payment and, if a fund is picked, an expense in that fund's register under RA salary or Salary) and **Generate payslip** (creates the payslip document on Lab or Solutions letterhead from the existing template, with its reference number and QR code; the employee sees it under My salary).
- Bulk: select rows, **Mark selected paid**, **Generate payslips**.
- A Superadmin sets or changes each person's monthly salary from the person's profile (salary history kept, as today's `salaries` table already supports).
- Closed months lock payroll like the rest of Finance.

## 5. Documents move out of the Documents page

| Document | New home | Who issues it |
|---|---|---|
| Payslip | Finance > Payroll (issue); the person's My salary (view) | Superadmin |
| Funder reports (fund sheet and overview exports) | Finance | Superadmin |
| Offer letter, appointment letter | Invite people: issuing the letter is a step in the invite (draft, preview, issue, then the invite email links it) | Admin, Superadmin |
| Experience, salary, employment and internship certificates, NOC, release letter | The person's profile in People: a **Documents** tab with Issue document | Admin, Superadmin (salary certificate: Superadmin) |
| My documents (what was issued to me) | My profile: Documents tab | Everyone, own only |

- The issuing flow stays the same as the current Documents tab (pick type, fill fields, preview on letterhead, issue with reference number and QR code); it is opened from the new places with the person already chosen.
- `/documents/*` routes redirect to the new places so old links keep working. The public `/verify` page stays.
- Permissions and audit rules do not change: viewing someone else's document and issuing one are audited.
- Built (phase 4): the person's Documents tab (`/people/view/?id=&tab=documents`), the issue flow at `/people/issue/` (`?person=`, `&invite=1`, `?draft=`), Settings, Documents for my own, Finance, Documents (`/finance/documents/`, payslips) and client-side redirects from `/documents/`, `/documents/hub/` and `/documents/issue/`. Invite person has "Issue an offer or appointment letter first": the invite is created with `sendEmail: false`, the letter is issued, then the resend sends the invite naming the letter. The salary certificate is offered to Superadmins only in the web app; the API still lets Admins issue it (tightening it is a permission change for a later decision).

## 6. Data model changes (D1)

- `fund_tags` (new): fund_id, tag (`lab_grant`, `company_fund`); a fund can have both.
- `funds`: add `code` (short fund code), `pi_user_id` (nullable), `pi_name` (for outside PIs), `award_id`, `status` (`planned`, `active`, `closed`), `project_id` (nullable link). Existing columns kept.
- `fund_people` (new): fund_id, user_id, role (`ra`), for assigned RAs.
- `budget_heads`: reused as categories; `allocated_poisha` becomes optional.
- `transactions`: add `expense_no` (per-fund sequence), `payee`, `receipt_ref`, `status` (`planned`, `pending`, `approved`, `void`).
- `salary_payments`: add `fund_id` and `transaction_id` (nullable) and `document_id` (the generated payslip).
- One migration; demo seed updated to the sheet's HealthTech example so the screens look like the sheet.

## 7. API (additions)

- `POST /v1/funds`, `PATCH /v1/funds/:id` (Superadmin): create and edit funds, kind, PI, RAs, categories.
- `POST /v1/funds/:id/categories`, `PATCH`, `DELETE` (soft) for categories.
- `GET /v1/finance/overview` extended with the portfolio and category breakdown.
- `GET /v1/finance/payroll?month=`, `POST /v1/finance/payroll/:userId/pay`, `POST /v1/finance/payroll/:userId/payslip`, bulk versions.
- `PUT /v1/people/:id/salary` (Superadmin).
- `GET /v1/funds/:id/export?format=xlsx|csv` and `GET /v1/finance/overview/export?format=xlsx` (PDF is made in the browser).
- Documents: existing endpoints reused; the web app calls them from Finance, People and Invite.

Each handler stays within 50 D1 queries; payroll bulk actions run in one `db.batch()` per chunk with history and audit rows.

## 8. Phases

| Phase | What ships | Estimate |
|---|---|---|
| 1 | Fund create and edit (kind, PI, RAs, award ID, status, code, categories), fund sheet in the sheet's layout, expense register with IDs, payee, receipt ref, status | 3 days |
| 2 | Overview as the portfolio: key figures, master table, category breakdown, filters | 2 days |
| 3 | Payroll: set salaries, payroll table, mark paid (with optional fund expense), payslip generation, bulk | 3 days |
| 4 | Documents moved: payslips in Finance, certificates on profiles, offer and appointment letters in Invite, redirects, Documents page removed | 3 days |
| 5 | Excel and PDF export of fund sheets and the overview | 2 days |

About 13 working days. Tests per the testing rules: permission tests for Member, Admin, Superadmin and an outsider on every endpoint; totals, category shares, burn rate and closed months in integer poisha.

## 9. Owner answers (2026-11-21)

1. Lab grant and Company fund are **tags, not one kind**: a fund can carry either tag or both, and the overview and portfolio can be filtered and sorted by tag. (Data model: `fund_tags` instead of a single `kind` column.)
2. "Generate invoice" in payroll means the **payslip**.
3. Yes: salaries paid through payroll fill the grant's RA salary line. In the sheet "RA" means an employee: assigned RAs are Big Brain people, matched by name and work email.
4. Expense statuses: Planned, Pending, Approved, plus Void for corrections.
5. The paused redesign work is committed on its own branch `feat/standard-redesign`; Finance v2 starts from a clean `main`.
