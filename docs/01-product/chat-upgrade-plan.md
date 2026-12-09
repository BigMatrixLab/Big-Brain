# Chat upgrade plan: Discord-style layout, formatting, image previews, file drawer

Status: plan, nothing built yet. Written 9 Dec 2026.

## Goal

Four changes to Chat, in this order of value:

1. Every message sits on the left, like Discord (yours included).
2. A sender's name is coloured by their role (Superadmin, Software engineer and so on).
3. Messages support Discord-style formatting: bold, italic, links with text, code, quotes, lists.
4. Images show inline (like WhatsApp or Messenger). PDFs open in a right drawer (like the Document Hub). Every other file keeps downloading as it does now.

## What exists today (checked in the code, 9 Dec 2026)

| Area | Today | Where |
|---|---|---|
| Message row | `ChatMessage` already takes `own`; own messages get right-side styling (`self-end` on thread links, `is-own` class) | `packages/ui/src/modules/work/chat-message.tsx`, `packages/design-system/themes/standard/v4/cards.css` |
| Role colour | The name already renders through `RoleName` with `author.role.color`, plus a `RoleBadge`. Needs an audit: it may be too subtle or the role colours may be too alike | `chat-message.tsx` lines 363 to 364, `message-row.tsx` (`PersonLink colored`) |
| Text | Plain text with `@mentions` only. No markdown library in the repo | `MessageText` in `chat-message.tsx`, `apps/api/src/modules/chat/text.ts` |
| Limit | 4000 characters per message | `packages/validation/src/chat.ts` |
| Files | Every attachment is a file card with a download button. Bytes upload to R2 after the message is sent | `post.ts`, `message-composer.tsx` |
| Preview | The Document Hub already previews PDFs and images: it fetches the file through the signed link, makes a local object URL and shows it in an `<iframe>` or `<img>` | `apps/web/src/modules/documents/components/hub-item-sheet.tsx` (`FilePreview`) |
| Storage | Messages live in the conversation Durable Object as JSON text, so adding optional fields needs no D1 migration | `apps/api/src/durable/conversation-store.ts` |

## Decisions to confirm first (Phase 0)

| Question | Recommendation |
|---|---|
| Store formatted text how? | Store the raw text the user typed (`**bold**`). Render on the client. The server and search keep working on plain text. |
| Which syntax? | Discord's: `**bold**`, `*italic*`, `__underline__`, `~~strike~~`, `` `code` ``, fenced code blocks, `> quote`, `- list`, `[text](https://link)`, bare links auto-link. `||spoiler||` later, if wanted. |
| Parser | A small parser of our own in `packages/shared` (pure function, no HTML strings, no `dangerouslySetInnerHTML`). No new dependency, easy to test, safe by construction. |
| Links | Only `http`, `https` and `mailto`. Open in a new tab with `rel="noopener noreferrer"`. |
| Which images preview? | PNG, JPEG, GIF, WebP. Not SVG (can carry scripts), not HEIC (browsers can't show it). |
| Image click | Opens the same right drawer as a PDF, so there is one viewer. |
| Other files | Unchanged: file card and download. |

## Phase 1: Everything on the left

Scope: layout only, no new data.

- Remove right-side alignment for own messages: thread link alignment, bubble or tint, status position.
- Keep what is useful for own messages: Edit and Delete in the hover menu, delivery state (Sending, Sent, Failed with Retry).
- Keep the avatar and grouping (consecutive messages by one person collapse under one header).
- Update the Chat component preview in `design/components/standard/` and its README.
- Both themes (Standard light and dark, FUI).

Done when: a conversation with your own and others' messages is one left-aligned column, in all three themes, on desktop and phone widths.

## Phase 2: Role-coloured names

Scope: make the role colour clear everywhere a sender is shown.

- Audit with real data: do Superadmin, Admin, Software engineer and the other roles have clearly different colours? Fix the role colours in the roles data if they are too alike (colours come from the API, never hard-coded).
- Name uses the role colour in the message header, thread pane, search results, pinned list and mention menu. Keep the role badge as the text signal, since colour is never the only signal.
- Contrast: the role colour must be readable on the light and dark surface. If a colour fails, derive a readable shade with a token function, not per-theme hex.
- Deleted-message and system rows keep a neutral name.

Done when: two people with different roles show visibly different name colours in light, dark and FUI, and each passes the contrast check.

## Phase 3: Formatting renderer (read side)

Scope: show formatted messages. No composer changes yet, so you can type the syntax by hand and see it render.

- `packages/shared`: `parseMessageText(text)` returns a small tree (text, bold, italic, underline, strike, code, code block, quote, list, link, mention, emoji). Unit tests cover nesting, unclosed markers, escaped characters, code blocks that must not parse inside, and hostile links such as `javascript:`.
- `MessageText` renders the tree as React elements. Mentions and `@everyone` keep working, and do not fire inside code.
- Emoji-only messages keep their large size.
- Long code blocks scroll sideways; they never widen the page.
- Edit mode shows the raw text.
- Search keeps matching the raw text.

Done when: the markdown test list passes and a message with every format renders the same in all themes.

## Phase 4: Composer formatting (write side)

Scope: make writing formatted text easy, like Discord.

- Keyboard: Ctrl or Cmd + B, I, U wrap the selection; Ctrl or Cmd + K adds a link; Shift+Enter keeps a new line; Enter sends.
- Paste a URL while text is selected: the selection becomes `[text](url)` (Discord does this).
- A slim formatting toolbar under the box with Bold, Italic, Strike, Code, Link, Quote, List (verb and icon buttons with tooltips, Lucide icons). Hidden on phones to save room, shortcuts still work.
- A short hint line the first time ("**bold**, *italic*, `code`").
- The inline editor for editing a message gets the same shortcuts.
- Drafts keep working per conversation.

Done when: you can bold, italic, quote and link from the keyboard and from the toolbar, and the draft survives switching conversations.

## Phase 5: Inline image previews

Scope: images show in the message. Nothing else changes yet.

- Types and validation: add optional `width` and `height` to the attachment (`packages/types`, `packages/validation`). The browser reads them before sending. Old messages without them still render, with a fixed-ratio box.
- Message row: an image attachment renders as a picture, not a file card. Max about 360 by 300, keeps its ratio, rounded corners, reserved space (no layout jump), skeleton while loading, alt text from the file name.
- Several images in one message form a small grid (up to 4, then "+N").
- Loading: signed link fetched only when the image scrolls into view, cached for the session, so a long log does not spend many API calls (free plan: 100,000 requests a day). Sending images use the local object URL, so they show at once.
- Failure state: "Could not load this image" with Retry and Download.
- Non-image files stay as the current file card.
- The server stays light: no resizing or thumbnails (10 ms CPU limit), the original is served.

Done when: an image sent in a channel shows inline for you and for others, a PDF and a DOCX still show as file cards, and a failed load shows the retry state.

## Phase 6: Right drawer for PDFs (and images)

Scope: click to view.

- Extract `FilePreview` from the Document Hub into a shared component (`apps/web/src/shared/files/`), so the Hub and Chat use the same code and rules (size limit, PDF in `<iframe>`, images in `<img>`).
- Chat: clicking a PDF card, or an image, opens the right drawer: the file name, the preview, Open and Download buttons, Close on Escape.
- Phone: the drawer is full screen.
- DOCX, ZIP and every other type: click downloads, exactly as now.
- Files over the preview limit fall back to download with a one-line note.
- Opening a file still checks access on the server through the existing signed-link route.

Done when: a PDF from chat opens in the drawer without leaving the conversation, and the Document Hub preview behaves exactly as before.

## Phase 7: Hardening and release

- Tests: parser unit tests (Phase 3), composer shortcut tests (Phase 4), a chat end-to-end test that sends formatted text, an image and a PDF.
- Chromium pass at desktop and phone widths, in Standard light, Standard dark and FUI.
- Accessibility: keyboard reachable toolbar, drawer focus trap and return focus, alt text on images, role colour never the only signal.
- Docs: update `docs/04-design` or the Chat component README, and `CHANGELOG.md` under Unreleased. No em dashes in UI copy.
- Rollout: one phase per pull request, merged to `main` in order.

## Order, size and dependencies

| Phase | Size | Needs |
|---|---|---|
| 0 Decisions | 15 minutes | You |
| 1 Left layout | Small | none |
| 2 Role colours | Small | Phase 1 (same row) |
| 3 Renderer | Medium | Decision on syntax |
| 4 Composer | Medium | Phase 3 |
| 5 Inline images | Medium | none (can run beside 3 and 4) |
| 6 PDF drawer | Medium | Phase 5 (shares the click target) |
| 7 Hardening | Small | all |

Phases 1 and 2 give visible results fastest. Phases 3 and 5 are independent and can be built in parallel by two agents with separate files.

## Risks

- Parser edge cases (nested markers, unclosed markers): contained by tests and by never producing HTML strings.
- Request count on the free plan: lazy image loading and a session cache.
- Very large images: the original is served, so the browser downscales it; the preview limit protects the drawer.
- A role colour that fails contrast: fixed in Phase 2 with a derived readable shade.
