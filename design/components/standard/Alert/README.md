# Alert

An inline message about the state of a page or form, with an icon, a title and a way forward.

## Look

Tinted rounded banner with no border: indigo for attention, red for problems, green for success, amber-soft for tips. A page-wide Banner variant sits under the toolbar.

Standard v4: A white card at 18px radius with the tone in a 32px icon tile (D5.4). Title in ink, one line of muted text, one action on the right (it wraps under the text when narrow). Info is indigo, attention uses the fixed warning tone, never the accent. The banner is the same card, one line.

CSS: `packages/design-system/themes/standard/v4/overlays.css`. Approved mockup: `design/components/standard/_redesign/overlays-status.html`. FUI is unchanged.

## UX rules

- Answer three questions: what happened, why, and what to do next.
- Always include the next action as a button or link when there is one.
- Do not use alerts for routine success; use a Toast.
- Dismissible only when ignoring it is safe.

## Accessibility

- `role="alert"` only for urgent, new problems; otherwise a plain region with a heading.
- The alert role covers the title and text only. Buttons and links (Retry, Dismiss) sit outside it, so a screen reader reads what happened, not the controls.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
