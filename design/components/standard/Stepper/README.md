# Stepper

Progress through a multi-step flow such as an expense request or 2FA setup.

## Look

Standard v4: A capsule track (D4.8): done steps are ink capsules with a tick, the current step is a white capsule with an accent ring on its number, later steps stay on the grey track. Details (who and when) sit under each segment. On phones every segment stays but only the current one shows its word.

The track is drawn from `bb-steps bb-steps--track` (the Stepper component). A bare `bb-steps` list, such as the expense request progress in Cards, keeps its own look.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

## UX rules

- Three to six steps. Labels are short nouns or past-tense states (Submitted, Approved, Paid).
- Show who acted and when under finished steps.
- Let people go back to finished steps when that is safe.

## Accessibility

- An ordered list; the current step has `aria-current="step"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
