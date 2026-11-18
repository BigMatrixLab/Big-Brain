# DateField

Date or time input with a calendar or clock icon; opens the native picker.

## Look

Field with a leading icon. Shows dates as "Thu 20 Nov 2026" and times in Dhaka time with the zone written once.

## UX rules

- Write dates the way people read them (Thu 20 Nov), not 20/11/26.
- Offer quick picks for common choices (Today, Tomorrow, Next Sunday).
- Block impossible dates instead of erroring after (no due date before today for new cards).

## Accessibility

- Every field has a visible `<label>`; placeholders are examples, never labels.
- Hints and errors are tied with `aria-describedby`; an invalid field sets `aria-invalid="true"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
