# fund-tracker

Fund tracker: funding calls on a board, Found, Applying, Applied, then Approved (opens a fund in Finance) or Rejected. Superadmin only.

| Page | Route | Who |
| --- | --- | --- |
| Fund tracker | `/fund-tracker/` | Superadmin |

- `pages/` the board. `components/` the card form and the approve and reject dialogs. `lib/tracker-view.ts` pure helpers with tests (lanes, summary, form).
- Data comes from `api.fundTracker` (`packages/api-client/src/modules/fund-tracker.ts`).
