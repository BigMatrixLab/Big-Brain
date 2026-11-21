# DateField

Date or time input with a calendar or clock icon; opens the native picker.

## Look

Standard v4: The filled well with the label inside, then a week strip (D4.7, option B): the week of the chosen day, the chosen day as a tall ink capsule, today ringed, Friday and Saturday lighter. Under it: previous and next week, and Open the month, which opens the month calendar as glass. An empty field keeps the strip folded until someone works in it. In the strip, Left and Right move a day, Up and Down a week, Home and End go to the week's ends, Enter or Space picks and Escape goes back to the field. While the month is open the strip steps out of the tab order. FUI keeps its field and calendar and hides the strip.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

## UX rules

- Write dates the way people read them (Thu 20 Nov), not 20/11/26.
- Offer quick picks for common choices (Today, Tomorrow, Next Sunday).
- Block impossible dates instead of erroring after (no due date before today for new cards).

## Accessibility

- Every field has a visible `<label>`; placeholders are examples, never labels.
- Hints and errors are tied with `aria-describedby`; an invalid field sets `aria-invalid="true"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
