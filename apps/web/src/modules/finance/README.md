# finance

Finance: funds, budget heads, fund sheets, overview, salaries, expense requests.

| Page | Route | Who |
| --- | --- | --- |
| Finance overview | `/finance/` | Superadmin; others get the no-access state with links to their requests and salary |
| Fund sheet | `/finance/fund/?id=` (`&head=` filters by budget head) | Superadmin |
| Report print view | `/finance-print/?kind=fund&id=` or `?kind=overview&entity=&tag=&status=` (`&print=1` opens the print dialog), outside the app shell | Superadmin |
| Expense requests | `/finance/requests/` (`?tab=approvals`, `?id=` opens one) | Everyone (own); Superadmins also see Approvals |
| My salary | `/finance/salary/` (`?slip=` opens a payslip) | Everyone (own only) |

- `pages/` one component per route. `components/` modals and sheets used only here. `lib/finance-view.ts` pure helpers with tests (totals, budget head state, form validation, request permissions).
- Data comes from `api.finance` (`packages/api-client/src/modules/finance.ts`). Money is integer poisha everywhere and shown with `formatTaka`.
- In-page state (open sheet, tab) lives in the query string through `useQueryParams`, which uses the History API so no route change happens.
- Receipts: the mock has no storage, so `useReceiptUpload` simulates the upload. With the real API it asks for a signed R2 URL through the client.

## Exports (funder reports)

- The Export menu (`components/export-menu.tsx`) on the fund sheet and the overview offers Excel, PDF and (fund only) the API's CSV. Excel and PDF are recorded first with `api.finance.recordExport` (`POST /v1/finance/exports`, audited); if that fails nothing is exported.
- Excel is built in the browser from the same JSON the page shows: `lib/export-data.ts` picks the rows and labels, `lib/export-workbook.ts` lays them out like the owner's sheet tabs as plain data, and `lib/export-files.ts` turns that into an .xlsx.
- Library: `write-excel-file` 4.1.1 (MIT, one dependency, `fflate`). Chosen over `exceljs` (about 1 MB minified, and it pulls Node polyfills) because it covers what the sheet needs (number formats, bold, borders, column widths, merged cells, frozen rows) in about 70 KB minified, 19 KB gzipped. It is imported with `import()` only when someone picks Excel, so the app's first-load bundle does not change. It only writes files; swapping it means rewriting `export-files.ts` and the cell helpers in `export-workbook.ts`, nothing else, so no decision record.
- Totals are written as values computed by the API in integer poisha (not formulas), so they match the screen and show in viewers that do not recalculate.
- PDF is the print view (`pages/finance-print-page.tsx`) rendering `ReportPage` from `packages/document-templates` (decision 0005): letterhead by the fund's entity, the overview on Lab or Solutions when every listed fund belongs to it and on a neutral header otherwise, flowing over A4 pages (overview landscape).
