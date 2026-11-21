# StatusTag

Tag with an icon and one word for a state: Done, Paid, Late, Due soon, Missing, Draft, Live.

## Look

Rounded tinted tag, 22px. Green for done, indigo for attention, red for problems, amber-soft for live, grey for neutral. The icon differs per state so colour is never the only signal.

Standard v4: A tinted capsule with a darker word (D5.5): the tone at 12% behind the tone mixed toward black (light) or white (dark). Measured: 7.6 to 7.8:1 in light, 6.2 to 8.6:1 in dark. Late, Due soon and Pending use the fixed warning tone, never the accent. Live is an ink capsule; Draft and Muted are grey with ink text.

CSS: `packages/design-system/themes/standard/v4/overlays.css`. Approved mockup: `design/components/standard/_redesign/overlays-status.html`. FUI is unchanged.

## UX rules

- One word, two at most. Same word for the same state in every module.
- Pick the icon from the state, not the module: check for done, clock for due, alert for missing.

## Accessibility

- The word is the accessible text; the icon is hidden.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
