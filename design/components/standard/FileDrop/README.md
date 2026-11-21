# FileDrop

Drop zone for receipts, chat files and documents, with a visible Browse button and upload progress.

## Look

Standard v4: A dashed glass tray. The prompt row holds a round upload tile, the title and accepted types, and Browse on the right; chosen files sit in the same tray as white capsule chips with status and remove. Dragging over turns the edge solid ink and tints the tray.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

## UX rules

- Always offer a Browse button; dragging is never the only way.
- State the accepted types and size limit before upload, not after a failure.
- Show per-file progress and let people cancel. A failed file keeps its row with Retry.
- Take a photo is offered on phones for receipts.

## Accessibility

- The zone is a labelled button that opens the file picker; progress uses `role="progressbar"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
