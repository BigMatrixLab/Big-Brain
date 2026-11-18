# MoneyField

Amount input in taka with Bangladeshi grouping (1,25,000), stored as poisha.

## Look

Taka sign in a grey cap joined to a right-aligned mono field. Shows the amount in words under the field for large sums.

## UX rules

- Format with lakh grouping as people type; accept pasted numbers with or without commas.
- Show the remaining balance of the chosen budget head as a hint, and warn (indigo) before it goes over.
- Never round: two decimal places at most, stored as integer poisha.

## Accessibility

- Every field has a visible `<label>`; placeholders are examples, never labels.
- Hints and errors are tied with `aria-describedby`; an invalid field sets `aria-invalid="true"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
