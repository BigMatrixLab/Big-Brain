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
