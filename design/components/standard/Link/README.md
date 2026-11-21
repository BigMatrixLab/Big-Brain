# Link

Inline text link in deep amber for navigation inside sentences.

## Look

Standard v4: Ink text with a soft underline that firms to 2px on hover; external links end with a small arrow. The focus ring replaces the underline.

CSS: `packages/design-system/themes/standard/v4/forms.css`. FUI is unchanged.

## UX rules

- Links go somewhere; buttons do something. Never style a link as a button or the reverse.
- Link text says where it goes ("Open the Q3 budget"), never "click here".
- Mark links that leave Big Brain with the arrow icon and open them in a new tab.

## Accessibility

- Real `<a href>`. External links add "(opens in a new tab)" as screen-reader text.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
