# Button

Rounded command button with an optional icon; the only way to trigger an action.

## Look

Standard v4: Capsules. Solid is ink (one per view); Default and Secondary are white capsules with a hairline (D4.2); Ghost has no fill; Danger is a red outline that fills red only on hover. 40px tall (small 32, large 48), 44px on touch screens. Pressed toggles turn ink. A split button (ButtonGroup) is one capsule with a hairline before the chevron. Busy keeps the width and shows a ring spinner.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

## States

Default, hover (slightly darker), pressed (scales to 98%), focus (amber ring), busy (spinner, new label), disabled (40%).

## UX rules

- One Solid button per view, for the action the page exists for (Submit log, Approve). Everything else is Default, Secondary or Ghost (Apple HIG: one or two prominent buttons per view).
- Label = verb + noun: "Add card", "Submit log". Never "OK" or "Yes".
- Add a leading icon when it speeds recognition (Add, Upload, Download, Send). The label stays: icons alone are understood far less often than icons with words.
- Use a trailing chevron only when the button opens a menu; end the label with an ellipsis only when it opens a dialog that asks for more input ("Export...").
- Never make a destructive button Solid or the default. Prefer Undo over a confirmation for reversible actions; confirm only what cannot be undone.
- Anything slower than 1 second: show a spinner and change the label ("Submit log" becomes "Submitting..."), keep the width, and block double submits.
- Split button: main action plus a chevron for related options (Approve, with Approve and pay in the menu).

## Accessibility

- Native `<button>`; the visible label is the accessible name. Icons are `aria-hidden`.
- Busy state sets `aria-busy="true"` and `aria-disabled`; focus stays on the button.
- 40px tall on desktop (FUI 36px), 44px on touch screens (`pointer: coarse`).

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
