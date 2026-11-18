# FileDrop

Drop zone for receipts, chat files and documents, with a visible Browse button and upload progress.

## Look

Dashed rounded zone with an upload icon tile. While dragging over it the zone turns amber. Each file then shows as a row with type icon, progress, and remove or retry.

## UX rules

- Always offer a Browse button; dragging is never the only way.
- State the accepted types and size limit before upload, not after a failure.
- Show per-file progress and let people cancel. A failed file keeps its row with Retry.
- Take a photo is offered on phones for receipts.

## Accessibility

- The zone is a labelled button that opens the file picker; progress uses `role="progressbar"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
