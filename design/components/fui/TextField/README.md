# TextField

Single-line input with a micro label above, optional hint and error below.

Anatomy: `bb-field` > `label.bb-label` + `input.bb-input` + `.bb-field__hint` or `.bb-field__error`. Error state: add `bb-input--error` and `aria-invalid="true"`, and connect the message with `aria-describedby`. Focus turns the border signal green with a soft glow; error focus glows red.

Inputs sit on `bg` even inside panels, so they read as wells.
