# Panel

The basic FUI container: chamfered frame, header strip with title and live value, body and optional footer.

Anatomy: `.bb-panel.bb-cut` > `.bb-panel__head` (label left, `.bb-panel__meta` right) + `.bb-panel__body` + optional `.bb-panel__foot`. Wrap in `.bb-bracketed` when focused or selected. `bb-panel--alert` turns the frame red.

## Rules
- One level of panels. Never nest a panel in a panel; use dividers or tables inside.
- The meta value on the right is always real data (count, last updated time).
- On page load panels draw their border then fade in (240ms + 160ms), staggered 50ms.
