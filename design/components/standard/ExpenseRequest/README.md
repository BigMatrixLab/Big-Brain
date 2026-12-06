# ExpenseRequest

One expense request from submit to paid: amount, details, receipt, approval steps and the next action.

## Look

Card with the amount large in mono, a details list with icons, the receipt as a file row, a circle stepper and the actions for the viewer's role.

## UX rules

- Show the next action for the person looking: Approve and Reject for an approver, Mark paid for finance, nothing for others.
- Reject asks for a reason in place (one text field), so the requester knows what to fix.
- Every change writes history; "View history" opens it.

## Accessibility

- The stepper is an ordered list; the amount is read as "62 thousand taka".

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).

## Standard v4

- What changed: The head is a two-column grid (number and title); amounts keep mono tabular figures. `finance.css` adds the request sheet and list rows.
- Styled by: `packages/design-system/themes/standard/v4/cards.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: Request rows and the Approve and Decline buttons are 44px below 1440 wide.
- The preview loads the v4 CSS, so it shows this look.
