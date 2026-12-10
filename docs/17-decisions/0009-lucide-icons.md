# 0009. Lucide is the icon set

- **Status:** Accepted
- **Date:** 2026-11-18

## Context

The FUI design system used a small hand-drawn icon set. The Standard UX pass needed many more icons (about 50 meanings) in one consistent style, and the app shares markup between themes, so it can only use one set in code.

## Decision

Use [Lucide](https://lucide.dev) (ISC licence, free for commercial use) for every icon in both themes, through `lucide-react` pinned to the version in `packages/design-system/icons/icons.json`. The vocabulary in `icons.json` assigns one meaning to each icon. Icons sit next to text labels; icon-only buttons are limited to well-known actions and always have a tooltip and an accessible name.

## Consequences

- No Material icons, no mixed sets, no emoji outside chat reactions.
- New meanings are added to `icons.json` before use.
- FUI's previews still show the earlier hand-drawn icons; in the app FUI uses Lucide too, styled by its CSS (for example square line caps).
- Upgrading Lucide is a deliberate change: bump the pinned version and check the vocabulary still renders.

## Addendum (2026-11-21, voice)

Decision V8 of the voice design and decision 0016 add a "Voice and video" group to the vocabulary: mic-off, video-off, headphones, headphone-off, screen-share, phone-off, phone, picture-in-picture-2, maximize, minimize, keyboard, music, arrow-right-left, audio-lines and gauge. The struck mic and camera drawn in the mockups are replaced by Lucide's own off icons. The decision itself is unchanged.

## Addendum (2026-12-10, chat)

Saved messages add one icon to the vocabulary: bookmark ("Saved messages"). The decision itself is unchanged.
