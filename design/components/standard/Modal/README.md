# Modal

A focused sheet for short tasks and for confirming what cannot be undone.

## Look

20px radius sheet with a deep soft shadow over a blurred, dimmed background. An icon tile leads the title. Buttons sit bottom right: cancel left, main action right.

Standard v4: Glass card at 26px radius over a lightly blurred page. A 44px round icon tile sits above a large title (22px); a neutral dialog's tile is ink on grey, a destructive one red. Actions sit bottom right, Cancel (a soft grey capsule) then the verb button; the danger verb is repeated and never the default. Phones (under 640px) stack full-width 44px capsules, the verb on top (D5.1).

CSS: `packages/design-system/themes/standard/v4/overlays.css`. Approved mockup: `design/components/standard/_redesign/overlays-status.html`. FUI is unchanged.

## UX rules

- Use sparingly: modals stop the flow. Prefer inline editing and Undo for reversible actions.
- The title says what will happen ("Deactivate Farhan's account?") and the button repeats the verb ("Deactivate"), never "OK".
- Explain the consequence in one or two sentences, including what is kept.
- For high-risk actions (deactivate, close a month) the main button is Danger and is not the default; Return does not trigger it.
- Escape and the close button always cancel. Focus returns to what opened the modal.

## Accessibility

- `role="dialog"` (or `alertdialog` for confirmations), `aria-modal`, focus trapped inside, first focus on the safest control.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
