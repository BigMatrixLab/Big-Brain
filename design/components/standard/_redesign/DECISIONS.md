# Standard redesign: owner decisions

Mockups live next to this file. Nothing ships to the app until a batch is approved here.

## Global

- Standard only. FUI must not change.
- Look: ink on paper, Pinterest monochrome references, Geist type.
- Glassmorphism wherever something floats over content (panels, toolbars, tab bars, menus, popovers, toasts, modals). Content surfaces stay solid for contrast. `prefers-reduced-transparency` makes all glass solid.
- Every component gets a structural redesign, not only colour or token changes.

## Batch 1: shell and navigation (shell-nav.html), 2026-11-21

- Approved: two-layer sidebar (ink rail plus glass context panel), week card, scope switcher in the panel, sliding ink tabs, white-thumb segmented control, pagination, floating ink tab bar on phones.
- Breadcrumbs: use the lower sample. Home chip, "···" chip for folded levels, chips joined by "/", current place is the ink chip.
- Toolbar: no white band. The toolbar is transparent over the page and only turns to glass once the page scrolls under it.

## Batch 2: data and charts (data-charts.html), 2026-11-21

- Approved as proposed with the recommended options:
  - D2.1 StatCard: hero figure, delta capsule, sparkline wash.
  - D2.2 Table on phones: two-line rows in one panel.
  - D2.3 Line chart: ink line, area wash, hero figure.
  - D2.4 Single-series bars: grey bars, hovered bar in ink.
  - D2.6 Gauge: tick ring.
  - D2.7 Budget head meter: continuous bar with a pace line.
  - D2.8 Log Book matrix: tiles with icons.
- Exception: **D2.5 share of a total uses Option B**: one 100% bar with a ranked list (no donut).

## Batch 4: forms and controls (forms-controls.html), 2026-11-21

- Approved as proposed with the recommended options:
  - D4.1 Fields: filled well, label inside.
  - D4.2 Secondary button: white capsule with a hairline.
  - D4.3 Checkbox checked: amber accent.
  - D4.4 Switch: check in the thumb.
  - D4.5 Money field: large figure, words and budget line.
  - D4.6 Code input: six wells split 3 and 3.
  - D4.8 Stepper: capsule track.
- Exception: **D4.7 date field uses Option B**: week strip, full month on demand.
- Build note: put "Noto Sans Bengali" straight after Geist in the font stacks so the taka sign does not fall back to a system face.

## Batch 3: cards, lists and module pieces (cards-lists.html), 2026-11-21

- Approved with the recommended options:
  - D3.1 Chat messages: flat thread, one head per run.
  - D3.2 Kanban card: cover strip with labels as words and the reference.
  - D3.3 Composer: floating glass capsule.
  - D3.4 Notifications: people first, actions in the row.
  - D3.5 Fund summary: paper card with one budget bar (the ink card stays for the Log Book week).
  - Panel, kanban lane, document list, Log Book entry and expense request as proposed.
- Keep as they are now (owner prefers the current version): **week rail** (D3.6 not taken) and **empty state**. They keep today's Standard v3 styling.

## Batch 5: overlays, status and identity (overlays-status.html), 2026-11-21

- Approved as shown ("it looks good"), with the recommended options:
  - D5.1 Modal: action row, Cancel then the verb button; phones stack full-width capsules.
  - D5.2 Sheet: floating glass panel 8px from the edges.
  - D5.3 Toast: ink glass capsule with inline Undo.
  - D5.4 Alert: white card, tone in an icon tile.
  - D5.5 Status tag: tinted capsule with a darker word (7.5:1 light, 6.15:1 dark).
  - D5.6 Avatar: monochrome initials (role colour stays on the role badge).
  - D5.7 Sign-in: centred glass card over the ambient field.
- Adds a fixed warning tone token (#b45309 light, #ffb340 dark) for Late and warning alerts, independent of the personal accent.

## Voice, video and streaming (voice.html), 2026-11-21

- Approved ("perfect, go with recommended ones").
- V1 Watching view: theater, the stream takes about 96% of the window; rail and panel collapse to a thin edge; full screen and pop out.
- V2 Controls: one glass capsule that auto-hides after 2.5 seconds, never while focused.
- V3 Everyone else: a handle at the centre of the right edge opens a 3D fan of person cards on a curved arc, scrollable when there are many (owner reference 1).
- V4 Camera calls: the meeting layout from owner reference 2 (no in-call chat).
- V5 Person card: owner reference 3 (full-bleed camera or initials, progressive blur at the bottom, frosted bezel, capsule action).
- V6 Voice dock at the foot of the context panel (capsule above the tab bar on phones).
- V7 Incoming DM call: corner glass card.
- V8 Add mic-off, video-off, headphones, headphone-off, screen-share and phone-off to the icon vocabulary (decision 0009 update when built).
- To fix when built: phone watching view uses the fan too; the right-edge handle 44px wide on touch; card text contrast over the blur measured to 4.5:1.
