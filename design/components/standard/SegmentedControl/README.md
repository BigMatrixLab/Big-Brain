# SegmentedControl

Switches between two to five views of the same content, such as Board, List and Calendar.

## Look

A soft capsule track with a white thumb that slides to the chosen option (never ink: ink is for tabs and the main action). Options may carry an icon before the word. Sizes: default and `sm` (`bb-segctrl--sm`) for toolbars and panel heads; `block` fills its container with equal options. Reduced motion: the thumb moves without sliding.

CSS: `packages/design-system/themes/standard/v4/nav.css`. The thumb (`bb-segctrl__thumb`) is hidden in FUI.

## UX rules

- Use for views or filters of one thing, never for actions or navigation between pages.
- Two to five options with short, parallel labels. Icons help scanning; keep the words.
- The choice applies at once; no Save button.

## Accessibility

- `role="radiogroup"` with `aria-checked`, or buttons with `aria-pressed`. Arrow keys move between options.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
