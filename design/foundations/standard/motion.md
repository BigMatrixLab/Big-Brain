# Motion

Gentle and quick, like Apple's own apps. Everything eases out with `cubic-bezier(0.2, 0.8, 0.2, 1)`. Nothing loops except loading indicators. No boot sequence and no ambient motion.

| Moment | Effect | Duration |
| --- | --- | --- |
| Page change | Content fades in and rises 4px | 200ms |
| Panel load | Fade in, panels stagger by 30ms | 180ms |
| Modal open | Scales from 96% and fades in; background blurs and dims | 240ms |
| Modal close | Fades and scales to 98% | 160ms |
| Menu and popover | Scales from 97% at the anchor and fades | 160ms |
| Toast | Slides down 8px and fades in | 220ms |
| Button press | Scales to 98% | 120ms |
| Switch | Knob slides with a slight overshoot | 220ms |
| New chat message | Fades in and rises 6px | 180ms |
| Card drag | Lifts (deeper shadow), scales to 102%, tilts 2 degrees | follows pointer |
| Loading | Slim bar slides across; skeleton rows pulse | 1.4s and 1.6s loops |

## Rules

- Animate `transform` and `opacity` only.
- Reduced motion turns every transition into a fade of 100ms or less.
- No flashing faster than 3 times a second.
