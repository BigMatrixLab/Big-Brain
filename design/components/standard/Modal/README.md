# Modal

A focused sheet for short tasks and for confirming what cannot be undone.

## Look

20px radius sheet with a deep soft shadow over a blurred, dimmed background. An icon tile leads the title. Buttons sit bottom right: cancel left, main action right.

## UX rules

- Use sparingly: modals stop the flow. Prefer inline editing and Undo for reversible actions.
- The title says what will happen ("Deactivate Farhan's account?") and the button repeats the verb ("Deactivate"), never "OK".
- Explain the consequence in one or two sentences, including what is kept.
- For high-risk actions (deactivate, close a month) the main button is Danger and is not the default; Return does not trigger it.
- Escape and the close button always cancel. Focus returns to what opened the modal.

## Accessibility

- `role="dialog"` (or `alertdialog` for confirmations), `aria-modal`, focus trapped inside, first focus on the safest control.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
