# 0014. The Fund tracker opens funds through the finance service

- **Status:** Accepted
- **Date:** 2026-11-23

## Context

Funding calls are tracked on a board from Found to Approved or Rejected. An approved call must become a fund in Finance at once, with its award, dates and the finance sheet's five categories. Modules may not write each other's tables.

## Decision

- The Fund tracker is its own module (`fund-tracker`) with two tables, `fund_opportunities` and `fund_opportunity_history`. Superadmin only.
- Approving a card calls the finance module's exported `createFundStatements`, which returns the statements that create the fund. The tracker adds its own card update and history row and runs them all in one `db.batch()`, so the card is approved and the fund opens together or not at all.
- Approved cards stay in Approved and cannot move. To undo, the fund is closed in Finance.
- Money received from a funder stays as income entries on the fund. "Still to receive" is the award minus those entries, computed, never stored.

## Consequences

- One code path creates funds: New grant on the overview uses the same service.
- Cards are archived, never deleted, and every change writes a history row. Approval is audited as `finance.opportunity_approved`.
