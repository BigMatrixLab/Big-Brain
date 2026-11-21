# Toast

Brief, non-blocking confirmation that something happened, with Undo where possible.

## Look

White rounded card with a coloured icon and a soft shadow. A thin bar shows the time left.

Standard v4: An ink glass capsule (D5.3): tone icon, one line of what happened, Undo inline as a soft capsule, a hairline before Dismiss, and a thin line that drains while it waits. Light ink in dark mode. Placement is unchanged; on phones it is centred.

CSS: `packages/design-system/themes/standard/v4/overlays.css`. Approved mockup: `design/components/standard/_redesign/overlays-status.html`. FUI is unchanged.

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
