# Tabs

Switch between sections of one page, such as a project's Board, Chat, Files and Activity.

## Look

All tabs sit in one soft capsule track. A single ink capsule (the thumb) slides to the selected tab; it is measured from the tab on selection, resize and font load, and before that the selected tab draws the ink capsule itself, so it also shows without JavaScript. Counts are outlined numbers that invert inside the capsule; red when something needs attention. On phones the track scrolls sideways. Reduced motion: the thumb moves without sliding.

CSS: `packages/design-system/themes/standard/v4/nav.css`. The thumb (`bb-tabs__thumb`) is hidden in FUI.

## UX rules

- Two to seven tabs. Labels are nouns of one or two words.
- Tabs switch content in place and keep the URL in sync so links and Back work.
- Use a SegmentedControl for views of the same data (Board, List).

## Accessibility

- `role="tablist"`, `tab`, `tabpanel`; arrow keys move between tabs.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
