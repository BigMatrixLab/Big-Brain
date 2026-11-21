# MoneyField

Amount input in taka with Bangladeshi grouping (1,25,000), stored as poisha.

## Look

Standard v4: A large light figure in a filled well (D4.5): the label and a BDT tag on top, the taka sign and amount at 44px, the amount in words inside the well under the figure. With `remaining`, a budget bar under the well shows how much of what is left this amount takes; over the head it turns to indigo stripes and the warning says by how much.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

## UX rules

- Format with lakh grouping as people type; accept pasted numbers with or without commas.
- Show the remaining balance of the chosen budget head as a hint, and warn (indigo) before it goes over.
- Never round: two decimal places at most, stored as integer poisha.

## Accessibility

- Every field has a visible `<label>`; placeholders are examples, never labels.
- Hints and errors are tied with `aria-describedby`; an invalid field sets `aria-invalid="true"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
