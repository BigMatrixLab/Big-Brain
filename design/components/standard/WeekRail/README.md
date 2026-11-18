# WeekRail

The log week from Sunday to Thursday, Dhaka time, with today and the Thursday deadline marked.

## Look

Five rounded day cards. Days with lines show a green check, today is filled amber with a pencil, Thursday shows a flag and "Due 23:59" in indigo.

## UX rules

- The week is fixed: Sunday to Thursday. Friday and Saturday never appear.
- Show the deadline in words with time and zone once ("Due Thu 23:59, Dhaka").
- Days are buttons that jump to that day's lines.

## Accessibility

- Today uses `aria-current="date"`; each icon has text equivalents in the day's label.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
