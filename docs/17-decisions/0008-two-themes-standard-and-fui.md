# 0008. Two themes: Standard and FUI

- **Status:** Accepted
- **Date:** 2026-11-18

## Context

The first design system was a futuristic heads-up display (FUI) look, which the COO wants. It is striking but tiring for a full working day. Most people need a calm, familiar interface.

## Decision

Big Brain ships two themes that share one component library:

- **Standard** is the default for everyone: Apple-like, rounded, light and dark modes that follow the device, amber accent.
- **FUI** is optional, chosen per person in their profile: dark only, chamfered, signal green, optional sounds.

Both themes use the same `bb-` class names, the same token names and the same type aliases (`type-page-title`, `type-ui` ...). Only token values and each theme's `components.css` differ. The active theme is set with `data-theme` on `<html>` and one theme's stylesheets loaded at a time; Standard's mode is set with `data-mode` (`auto`, `light`, `dark`).

In Standard, amber is split into `accent` (fills, with dark `on-accent` text) and `accent-text` (deep amber for text, links and lines), because bright amber on white fails contrast. Attention is indigo so that amber only ever means "you can act on this". The Superadmin role colour is teal so names never look like links.

## Consequences

- Every screen is built once and checked in Standard light, Standard dark and FUI.
- Components never branch on the theme in TypeScript; theme-only looks use CSS (`fui:` and `standard:` variants, or the theme's `components.css`).
- Profiles store `theme`, `mode` and `sounds`. The choice is also kept in `localStorage` and applied before first paint.
- Adding a token means adding it to both themes' `tokens.json`.
