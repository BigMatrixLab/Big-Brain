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

## Standard v4

- What changed: Dialogs are glass (`--glass-strong` with blur) at 26px radius over a blurred scrim; the footer keeps one Solid button.
- Styled by: `packages/design-system/themes/standard/v4/overlays.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: Footer buttons are 44px below 1440 wide; the dialog is 440px wide and fills the width on phones (below 640px).
- The preview loads the v4 CSS, so it shows this look.
