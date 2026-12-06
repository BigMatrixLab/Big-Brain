# Button

Rounded command button with an optional icon; the only way to trigger an action.

## Look

Default is tinted (amber-soft with deep amber text); Solid is a full amber fill; Secondary is white with a hairline and soft shadow; Ghost has no fill; Danger is red-tinted. 36px tall, 10px radius, sentence-case labels.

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
- 36px tall on desktop, 44px on touch screens (`pointer: coarse`).

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).

## Standard v4

- What changed: Pill buttons with an edge ring instead of a border and a soft hover well; Solid is ink with `--on-ink` text; press scales to 0.97; focus is the shared `--ring-focus` ring.
- Styled by: `packages/design-system/themes/standard/v4/forms.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: 44px high below 1440 wide (also inside `.bb-cq` and card sheets in `cards.css`), the default size at 1440 and above.
- The preview loads the v4 CSS, so it shows this look.
