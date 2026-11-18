# Motion

Full cinematic, with limits: motion near what people read or type is short and happens once. Only ambient effects loop, and Focus mode turns them off.

| Moment | Effect | Duration | Easing |
| --- | --- | --- | --- |
| Boot sequence (first sign-in of the day) | Grid fades in, frames draw, rings spin up, StatusBar types in, panels fill. Any key or click skips. | 2.5s max | ease-out |
| Panel reveal | Border draws, then content fades; panels stagger by 50ms | 240ms + 160ms | ease-out |
| Modal open | Corner brackets draw in from the corners, then content | 220ms | ease-out |
| Modal close | Fade and shrink 2% | 140ms | ease-in |
| Page title | Character decode, once per visit | 400ms | linear |
| Hero numbers | Count up from zero on first load | 600ms | ease-out |
| Hover | Border brightens, brackets hint | 120ms | linear |
| Focus | Glow and brackets | instant | none |
| Switch | Knob slides, glow appears | 160ms | ease-in-out |
| New chat message | Slides up 8px and fades in | 160ms | ease-out |
| Toast | Slides in from the right with a light sweep along its edge | 200ms | ease-out |
| Card drag | Lifts, tilts 1.5 degrees, brackets on; drop lanes outline | follows pointer | none |
| Loading | Scan line across the panel header | 1.4s loop | ease-in-out |
| Error | Single horizontal glitch on the failed element | 150ms | steps(3) |
| Ambient: grid drift | Background grid moves very slowly | 60s loop | linear |
| Ambient: radar sweep | Dashboard gauges only | 6s loop | linear |
| Ambient: scanlines | Static 3% overlay | none | none |

## Rules

- **Focus mode** (switch in the StatusBar) removes every ambient row above.
- **Reduced motion** forces Focus mode on, skips the boot sequence and turns every transition into a fade of 100ms or less.
- **No flashing** faster than 3 times a second, anywhere.
- Animate `transform` and `opacity` only, so motion stays smooth on mid-range phones.
- Motion and sound start together: the Open sound plays as the modal brackets begin to draw.
