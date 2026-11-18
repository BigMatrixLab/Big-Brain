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
