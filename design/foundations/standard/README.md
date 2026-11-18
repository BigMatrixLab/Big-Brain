# Big Brain Standard

The everyday theme of **Big Brain**, the internal platform of Big-Matrix Solutions and Big-Matrix R&D Lab. Calm, modern and layered, in the spirit of Apple's own apps: soft surfaces, rounded corners, real depth, one warm amber accent, and both light and dark modes that follow the device.

Standard is the default for everyone. **FUI** is the optional cinematic theme. Both share every component, class name and token name; only token values and `components/bundle.css` differ, so any screen works in either theme without changes.

## Principles

1. **Quiet by default.** Content leads; chrome recedes. Most of the screen is white (or near-black), with colour reserved for meaning.
2. **Depth, not decoration.** Layers are shown with soft shadows and translucency (sidebar and toolbar blur), never with heavy borders or gradients.
3. **One accent.** Amber marks what you can act on: primary buttons, selection, switches, links. Nothing else is amber.
4. **Comfortable for a full day.** Generous spacing, 14 to 15px text, no ambient motion, no sound unless chosen.
5. **Status is clear.** Green is done, indigo is attention, red is a problem. Always with an icon and a word.

## Voice

- Plain module and button names: Projects, Chat, Log Book, Finance, Documents.
- Buttons are verbs in sentence case: "Submit log", "Add card". Never all caps.
- Labels are sentence case and short. No em dashes in the interface.
- Official documents use each entity's letterhead, never this system.

## Colour

Two themes: **Light** (first, the fallback) and **Dark**. The app follows the device setting, and people can pin one in their profile.

| Role | Tokens |
| --- | --- |
| Surfaces | `bg` (window background), `surface` (cards, panels, menus, modals), `surface-raised` (hover, lanes, filled fields) |
| Lines | `separator` (hairlines, decorative), `control-border` (input and checkbox borders, 3:1 or more) |
| Text | `text`, `text-muted`, `text-label`, all 4.5:1 or more on `surface` in both modes |
| Accent | `accent` (amber fills), `on-accent` (dark text on amber), `accent-text` (deep amber for links and lines on light; bright amber on dark), `accent-soft` (tints) |
| Status | `success` green, `attention` indigo, `danger` red, each with a `-soft` tint |
| Roles | `role-superadmin` teal, `role-researcher` blue, `role-research-assistant` pink, `role-software-developer` violet |

**Why indigo for attention:** amber is the accent, so it cannot also mean "late" or "due soon". **Why deep amber for text on light:** bright amber on white is only 2:1, too faint to read, so links and chart lines use `accent-text` (5:1).

Role colours are stored per theme: each role keeps one hue and the app shows a light-mode and a dark-mode tone that both pass 4.5:1. No default role is amber, so names never look like links.

## Type

The system font: San Francisco on Apple devices, Inter everywhere else, Noto Sans Bengali for Bangla, SF Mono or JetBrains Mono for numbers.

| Style | Size | Use |
| --- | --- | --- |
| Large title | 34px bold | Dashboard greeting and hero numbers |
| Title 1 | 28px bold | Page titles |
| Title 2 | 22px semibold | Section titles |
| Headline | 17px semibold | Panel and modal titles |
| Body | 15px | Chat, long text |
| Callout | 14px | Default UI text, forms, Log Book |
| Subhead | 13px | Meta and helper text |
| Footnote | 12px semibold | Field labels and table headers |
| Figures | 22px and 13px mono | Money, IDs, times, with tabular figures |

## Shape and depth

| Element | Rule |
| --- | --- |
| Radius | `radius-sm` 6 (tags, chips), `radius-md` 10 (buttons, inputs, cards), `radius-lg` 14 (panels, toasts, tables), `radius-xl` 20 (modals, sign-in), `radius-pill` (switches, segmented controls, badges, avatars) |
| Shadows | `elevation-1` cards, `elevation-2` menus and toasts, `elevation-3` modals. Softer in light, deeper in dark. |
| Translucency | Sidebar, toolbar and modal backdrop blur the content behind (`blur-chrome`). |
| Focus | `ring-focus`: a 3px amber ring on every control. |
| Selection | A 2px amber ring around the selected card or panel. |

Not used: chamfers, brackets, grids, scanlines, glows, gradients, Material elevation.

## Spacing

Same 4px scale as FUI: `space-1` 4 up to `space-8` 32. Panels pad 16, gaps between panels 24, page padding 32.

## Iconography

**Lucide** (ISC licence, free for commercial use), pinned to one version. Line icons on a 24px grid, drawn at 16px in UI and 18 to 24px in icon tiles, 1.75px stroke, round caps and joins. Colour follows the text; tinted **icon tiles** (a rounded square at 15% of the module or state colour) lead panel titles, settings rows, notifications and empty states. Never Material Icons, never mixed sets. The full vocabulary is in the **Icons** card.

- Icons sit next to words. People predict what an icon does far more reliably when it has a label, so icon-only buttons are kept for close, more, edit, delete, search, filter and settings, and always get a tooltip.
- One icon, one meaning: clock means due, alarm clock means late, check means done.
- Status icons differ in shape so the interface reads in greyscale.

## UX principles

Drawn from Apple's Human Interface Guidelines, Nielsen Norman Group research and WCAG 2.2.

1. **Say what will happen.** Buttons are verb plus noun ("Submit log"); confirmations repeat the verb ("Deactivate"), never "OK".
2. **One prominent action per view.** The Solid amber button marks it; everything else is quieter.
3. **Undo beats "Are you sure?".** Reversible actions happen at once with an Undo toast; only irreversible ones ask first, and their Danger button is never the default.
4. **Validate kindly.** Check a field when people leave it, not while they type; say how to fix it; clear the error as soon as it is fixed.
5. **Never leave people waiting blind.** Under 1 second: nothing. Up to 10: skeleton or spinner with a new label. Longer: progress, time left, Cancel.
6. **Empty is a starting point.** Every empty list says why and offers the next step.
7. **Status is never colour alone.** Icon, word and colour together.
8. **Reachable by everyone.** Targets at least 24px (44px on touch), visible amber focus ring, every hover action also in a menu and on the keyboard, drag and drop always has a Move to alternative.
9. **Keep people's work.** Drafts auto-save and say so; failed sends keep their text with Retry.

## Layout

- Desktop: translucent sidebar (232px, collapses to a 64px rail), translucent toolbar (52px), content in cards on the `bg` colour.
- Phones: sidebar becomes a tab bar, cards go full width, touch targets 44px or more.

## Accessibility

- Text 4.5:1 and control borders 3:1 in both light and dark.
- Visible amber focus ring on every control; full keyboard support.
- Status always pairs colour with an icon and a word.
- Respects reduced motion and the device's light or dark setting.

## Using this system

- Load `tokens.css` and `components/bundle.css`. Classes are prefixed `bb-`, identical to FUI.
- Switch themes with the `data-theme` attribute (`light`, `dark`) and by loading the FUI stylesheet and tokens instead for the FUI theme.
- Motion and sound rules are in the **Motion** and **Sound** sections.
