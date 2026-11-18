# Toast

Brief, non-blocking confirmation that something happened, with Undo where possible.

## Look

White rounded card with a coloured icon and a soft shadow; slides down from the top right. A thin bar shows the time left.

## UX rules

- Use for results of the person's own action (Saved, Sent, Archived). System problems that need action use an Alert.
- Offer Undo for anything reversible instead of asking "Are you sure?" first.
- Stay 5 seconds, or 10 with an action; pause while hovered or focused. Errors stay until closed.
- One line of title, one line of detail at most. Stack up to three; newer on top.

## Accessibility

- Live region: `role="status"` for success, `role="alert"` for errors. Actions are reachable by keyboard before the toast leaves.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
