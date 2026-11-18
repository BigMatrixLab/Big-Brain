# Icons

Big Brain uses **[Lucide](https://lucide.dev)** (ISC licence, free for commercial use) in both themes. `icons.json` lists the vocabulary: every icon the app uses, grouped, with its one meaning. The pinned Lucide version is in `icons.json`; install that exact version (`lucide-react@<version>`).

Rules (full text in `design/components/standard/Icons/README.md`):

- Icons sit next to words. Icon-only buttons are allowed only for close, more, edit, delete, search, filter and settings, and always have a tooltip and an `aria-label` naming the action.
- One icon, one meaning everywhere: `clock` is due, `alarm-clock` is late, `circle-check` is done.
- 16px in UI, 18 to 24px in icon tiles, 1.75px stroke, round caps (FUI may render square caps through its CSS).
- No other icon sets, no Material icons, no emoji outside chat reactions.
- Need a new meaning? Add it to `icons.json` first, then use it.
