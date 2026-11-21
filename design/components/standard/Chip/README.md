# Chip

Card labels and filter values: a colour dot or icon plus text, optionally removable.

## Look

Grey rounded chip, 24px. Removable chips have a 20px round remove button that turns red on hover. Filter chips show the field name in grey.

Standard v4: A white capsule with a hairline, 28px tall. The remove button is a 24px grey circle (44px hit area on touch) that turns ink on hover. Selected toggle chips are ink.

CSS: `packages/design-system/themes/standard/v4/overlays.css`. Approved mockup: `design/components/standard/_redesign/overlays-status.html`. FUI is unchanged.

## UX rules

- Filter chips read "Field: value" so people know what is filtered; a Clear all link ends the row.
- The remove target is at least 20px with spacing to reach 24px (WCAG 2.2 target size).

## Accessibility

- Remove buttons are named ("Remove filter Assignee: Nadia").

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
