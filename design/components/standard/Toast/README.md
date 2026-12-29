# Toast

Brief, non-blocking confirmation that something happened, with Undo where possible.

## Look

White rounded card with a coloured icon and a soft shadow. A thin bar shows the time left.

On phones: one full-width row in the app's raised surface (dark in dark mode), with the icon in a tinted circle, the words, and Undo as a text button at the end. The time bar runs along the bottom edge. A toast that leaves by itself has no close button there: swipe it sideways to send it away, hold it to keep it. Errors keep the close button.

## Placement

- Wider screens (768px and up): top right, just below the toolbar, so it never covers the toolbar's buttons (Notifications, Help). Slides down into place.
- Phones (under 768px): above the bottom tab bar and the home indicator (`env(safe-area-inset-bottom)`), full width less the page gutter. Slides up into place.

## UX rules

- Use for results of the person's own action (Saved, Sent, Archived). System problems that need action use an Alert.
- Offer Undo for anything reversible instead of asking "Are you sure?" first.
- Stay 5 seconds, or 10 with an action; pause while hovered or focused. Errors stay until closed.
- One line of title, one line of detail at most. Stack up to three; newer on top.

## Accessibility

- Live region: `role="status"` for success, `role="alert"` for errors, on the title and detail only. Undo, the action and Dismiss sit outside it, so only what happened is read out.
- Actions are reachable by keyboard before the toast leaves.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
