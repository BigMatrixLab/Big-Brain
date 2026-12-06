# StatusTag

Tag with an icon and one word for a state: Done, Paid, Late, Due soon, Missing, Draft, Live.

## Look

Rounded tinted tag, 22px. Green for done, indigo for attention, red for problems, amber-soft for live, grey for neutral. The icon differs per state so colour is never the only signal.

## UX rules

- One word, two at most. Same word for the same state in every module.
- Pick the icon from the state, not the module: check for done, clock for due, alert for missing.

## Accessibility

- The word is the accessible text; the icon is hidden.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).

## Standard v4

- What changed: Tags take their tone from `--ov-tone` (done, amber, red, signal, neutral); an icon and a word are always shown. Text contrast is 7.5:1 in light mode and 6.15:1 in dark mode.
- Styled by: `packages/design-system/themes/standard/v4/overlays.css` (loaded after the base Standard theme in `STANDARD_V4` order). FUI does not load it.
- Target sizes: Tags are read-only labels and have no tap target.
- The preview loads the v4 CSS, so it shows this look.
