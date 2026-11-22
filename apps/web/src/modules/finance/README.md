# finance

Finance: funds, budget heads, fund sheets, overview, salaries, expense requests.

| Page | Route | Who |
| --- | --- | --- |
| Finance overview | `/finance/` | Superadmin; others get the no-access state with links to their requests and salary |
| Fund sheet | `/finance/fund/?id=` (`&head=` opens the register on that head's category) | Superadmin. Fund details, Spending by category, Expense register; Add expense, Edit details |
| Expense requests | `/finance/requests/` (`?tab=account`, `?tab=approvals`, `?tab=accounts`, `?id=` opens one) | Everyone: My requests and My account (total, paid, due by project, apart from salary); Superadmins also see Approvals and Member accounts |
| My salary | `/finance/salary/` (`?slip=` opens a payslip) | Everyone (own only) |

- `pages/` one component per route. `components/` modals and sheets used only here. `lib/finance-view.ts` pure helpers with tests (totals, budget head state, form validation, request permissions).
- Data comes from `api.finance` (`packages/api-client/src/modules/finance.ts`). Money is integer poisha everywhere and shown with `formatTaka`.
- In-page state (open sheet, tab) lives in the query string through `useQueryParams`, which uses the History API so no route change happens.
- Receipts: the mock has no storage, so `useReceiptUpload` simulates the upload. With the real API it asks for a signed R2 URL through the client.
