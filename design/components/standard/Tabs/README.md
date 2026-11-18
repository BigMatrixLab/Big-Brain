# Tabs

Switch between sections of one page, such as a project's Board, Chat, Files and Activity.

## Look

Text tabs with a small leading icon and a rounded amber underline on the selected one. Counts sit in grey pills; red when something needs attention.

## UX rules

- Two to seven tabs. Labels are nouns of one or two words.
- Tabs switch content in place and keep the URL in sync so links and Back work.
- Use a SegmentedControl for views of the same data (Board, List).

## Accessibility

- `role="tablist"`, `tab`, `tabpanel`; arrow keys move between tabs.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
