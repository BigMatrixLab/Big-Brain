# Standard v4 port log

Pass or fail per page from `pnpm design:gate` (scripts/design/v4-gate.mjs). Detail: `docs/04-design/v4-gate/<label>.json`.

## Phase 1: design layer (CSS, tokens, fonts), 3 Dec 2026: PASS

Checked by an Opus validator over four rounds, Chromium, 390, 768, 1024 and 1440 wide, Standard light and dark.

| Page | Result | Notes |
| --- | --- | --- |
| Sign-in | Pass 8/8 | Muted and amber text darkened over the glow (bridge in `v4/base.css`, until Phase 5). "Operations" wordmark waived (logotype). |
| Home | Pass 8/8 | Week chips fit at 768 (bridge, until Phase 6). Inline notification link waived (WCAG 2.5.8 inline exemption, until Phase 6). |
| Chat | Pass 8/8 | 2px glyph overhang on wrapped messages at 1024 waived (until Phase 8). |
| Project board | Pass 8/8 | |
| Finance fund | Pass 8/8 | Stat figures shrink to fit their card (`clamp(28px, 16cqi, 44px)`). |
| Leave | Pass 8/8 | |
| Person | Pass 8/8 | Role chips wrap in narrow cells. |
| Dashboard | Pass 8/8 vs the old code | Overdue tape back at the card edge; mini bar labels fit; past meetings on a solid surface; table card titles 44px tall on phones. Past meeting times are 2.4:1, as before (fix in Phase 6). |

- FUI: generated FUI CSS byte-identical to the old sources; parity spec 96/96. With zero tolerance, one phone screen (project page) differs by 2px in 3 of 7 runs even unchanged, so the spec keeps its 0.2% allowance until that screen is stable.
- E2E sign-in, home, two-factor: `home-cards` fails, and `two-factor-setup` is flaky. Both do the same on the old code.
- Not checked: WebKit and Firefox (Chromium only, as agreed for Big Brain).
