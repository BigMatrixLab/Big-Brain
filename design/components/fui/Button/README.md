# Button

Chamfered command button; the only way to trigger an action.

## Variants
| Variant | Class | Use |
| --- | --- | --- |
| Primary | `bb-btn` | The main action of a view: green outline. |
| Solid | `bb-btn bb-btn--solid` | One per screen at most, for the action the page exists for (Submit log, Approve). |
| Secondary | `bb-btn--secondary` | Neutral actions next to a primary. |
| Ghost | `bb-btn--ghost` | Low-emphasis actions in toolbars and panel headers. |
| Danger | `bb-btn--danger` | Destructive actions. Always confirm in a Modal. |

Sizes: `bb-btn--sm` (28px), default (36px), `bb-btn--lg` (44px, touch and sign-in). States: hover fills with `accent-soft`, focus adds `ring-focus`, `disabled` drops to `opacity-disabled`, `bb-btn--loading` hides the label and runs a scan line (add `<span class="bb-btn__scan"></span>`).

## Rules
- Labels are verbs in two words or fewer: "Submit log", "Approve", "Add card". Display font, uppercase by CSS, not typed in caps.
- Only the bottom-right corner is cut. Inside a panel, the cut paints the panel colour automatically.
- Plays the **Click** sound; Danger plays nothing until confirmed.
