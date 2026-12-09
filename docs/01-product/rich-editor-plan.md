# Rich text editor for Notes and Chat: plan

Status: plan only, nothing built.

## Goal

Typing in a note or a chat message looks like the finished result as you type, like the Gmail editor: no Markdown marks on screen, no Preview tab. A toolbar and keyboard shortcuts format the text. Pasting Markdown or formatted text from a web page turns into formatted text at once.

## Key decision: what is stored

**Markdown stays the stored format** in both places. The editor reads Markdown in and writes Markdown out.

Why:
- No API, database or migration change. Notes keep their version history and diff, "Copy Markdown" and `.md` import keep working.
- Chat keeps its stored text format (bold, italic, underline, strike, code, quote, lists, links, mentions), so old messages, search and the message renderer stay as they are.
- AI agents and exports read plain text.

Cost: the editor must round-trip. Text that goes in as Markdown has to come out the same. We prove it with a test corpus (see Tests).

## Choice of editor library

**Tiptap 3 (ProseMirror)** with a Markdown serializer, loaded lazily.
- Most complete for Gmail-style editing: toolbar, bubble toolbar, lists, tables, task lists, links, code blocks, paste rules, input rules (typing `**x**` or `- ` formats at once), mentions and emoji suggestions.
- Handles Bangla and other scripts, IME and right-to-left text through the browser's own `contenteditable`.
- Alternatives considered: Lexical (smaller, thinner Markdown and table support), Milkdown (Markdown first, smaller community), Slate (build it all ourselves). Not chosen.

## Notes editor

- Single editing surface in the note card: title field, then the rich editor. The Write / Preview switch and the side-by-side preview go away.
- Fixed toolbar at the top of the editor: Heading menu (Paragraph, H1 to H3), Bold, Italic, Underline, Strikethrough, Bulleted list, Numbered list, Task list, Quote, Code, Code block, Link, Table, Divider, Undo, Redo. A bubble toolbar on selection. 44px targets on touch, tooltips with shortcuts.
- Shortcuts: Ctrl or Cmd + B, I, U, K (link), Shift+X (strike), Ctrl+Z and Ctrl+Shift+Z, Markdown typing shortcuts (`# `, `- `, `1. `, `[ ] `, `> `, triple backtick).
- Paste: Markdown text becomes formatted text; HTML from the web, Google Docs or Word becomes formatted text (the existing converter in `shared/markdown` is reused for the clean-up). Dropping a `.md` file still opens a draft.
- Tables: add and remove rows and columns from a small menu.
- "View source" toggle (a small code icon) shows the raw Markdown for power users and for copying; off by default.
- The reader tab keeps `MarkdownView`. Task ticking in the reader is unchanged.
- **Autosave, like Google Keep. No Save or Cancel buttons.** See "Autosave" below.
- Limits unchanged: 100,000 characters (counted on the Markdown).

## Autosave (notes)

- Saves about 1 second after you stop typing, and at once when you leave the note, switch tabs or close the page. A small status next to the title says "Saving...", "Saved" (with the time) or "Not saved. Retry".
- A new note is created on the first real typing (title or text), so empty notes never pile up. "New note" opens an empty editor; leaving it empty creates nothing.
- Done button: a quiet "Done" returns to the reader (the text is already saved). Esc does the same. Pasting or dropping Markdown starts a note and saves it the same way.
- **No lost text:** every keystroke is also kept in the browser until the server confirms. If the connection drops, the status says "Offline, will save when back" and retries; reopening the tab restores the text.
- **Concurrent edits:** the version check stays. If someone else saved first, autosave stops, the status says "This note changed. Reload to see it" and your text is kept in the editor with "Copy my text" and "Reload note". Nothing is overwritten silently.
- **Version history stays readable.** One version per save would flood the history, so the API merges saves by the same person within 10 minutes into one history entry (its text and time update, its "Edited" label stays). The note's version number still goes up on every save. Restoring and the diff work as built.
- View-only people never see an editor, so nothing autosaves for them. Deleting a note is in the "More" menu with Undo, as now.
- API change (small): the update call accepts `autosave: true`; the server merges history rows for it. No schema change (the history row is updated in place; its `version` moves to the latest).

## Chat composer and message edit

Chat does not autosave: a message is sent with Enter. Editing a sent message saves with Enter and cancels with Esc, as today, and shows no buttons while editing beyond the toolbar.



- Same editor core in a compact mode: one line that grows to about 8 lines, no heading, table or divider.
- Enter sends, Shift+Enter makes a new line, Esc cancels an edit, Up arrow edits the last message (as today).
- Formatting buttons stay in the toolbar (desktop) and the same shortcuts work. Bold, italic, underline, strike, inline code, code block, quote, bulleted and numbered lists, links.
- `@` mentions and `:emoji:` suggestions move onto the editor's suggestion plugin, using the same pickers, keys and result text as today. A mention is saved exactly as now.
- Files: attach button, paste and drop of images and files work as now (attachments are separate from the text).
- Draft per conversation is kept as now. Pending, failed and retry sends keep their behaviour.
- The saved message text uses the existing chat format, so the message renderer and other clients are untouched. Anything the chat format cannot express (headings, tables) is not offered in the chat toolbar.
- Loaded only when the composer is first focused; until then a plain input shows, so the chat page opens as fast as today. (The composer is on the busiest page.)

## Shared pieces

- `apps/web/src/shared/rich-editor/`: `use-rich-editor.ts` (setup, Markdown in and out), `rich-editor.tsx` (the surface), `editor-toolbar.tsx`, `bubble-toolbar.tsx`, `table-menu.tsx`, `suggestions.ts` (mentions and emoji), `markdown-bridge.ts`, `extensions.ts` (note set and chat set).
- Styles in `packages/design-system/themes/standard/v4/` using the same `.bb-mdoc` look, so what you type matches what readers see (headings, lists, tables, code). Tokens only; Standard light, dark and FUI.
- The editing surface is the single place that formats; the toolbar in chat and notes is the same component with different buttons.

## Phases

| # | Phase | Work |
|---|---|---|
| 1 | Core | Tiptap setup, Markdown round-trip, toolbar, paste handling, styles, round-trip test corpus |
| 2 | Notes | Replace the textarea and preview, autosave with status and offline keep, history merging (API), view-source toggle, tables, tests |
| 3 | Chat | Compact mode, Enter and Shift+Enter, mentions and emoji on the suggestion plugin, attachments, edit-in-place, lazy load |
| 4 | Verify | Chromium desktop and phone, three themes, Bangla and mixed text, long messages, IME, screen reader names, bundle size, real paste from Docs and a web page |

Phases 2 and 3 can run in parallel after phase 1.

## Tests

- Round trip: a corpus of 60+ Markdown samples (headings, nested lists, tables, task lists, code with backticks inside, links, bold inside italic, Bangla text, emoji, very long lines, existing chat messages from the seed data). Markdown in, editor, Markdown out must give the same text, or a documented normalised form.
- Chat: Enter sends, Shift+Enter does not, a `@` mention saves as today, `:emoji:` works, a failed send keeps the text, an edit saves in the chat format, mentions are never broken by formatting.
- Notes: paste Markdown, paste HTML from a web page, `.md` drop, autosave after typing, close and reopen the tab (text restored), two people editing (conflict, no overwrite), history merges saves within 10 minutes, diff still readable.
- Browser: type `**bold**` and see it bold at once; undo and redo; keyboard-only use.

## Risks

1. **Bundle size.** About 150 KB gzipped for the editor. Mitigation: lazy loading in both places.
2. **Autosave and the version check.** Typing fast while another person saves must never overwrite them; handled by pausing on conflict.
3. **Round-trip drift.** Some Markdown (for example mixed list markers, or HTML) normalises on save. Mitigation: the corpus test, and the "View source" toggle so nothing is hidden.
4. **Chat is the busiest screen.** A bug in the composer blocks messaging. Mitigation: ship notes first (phase 2), keep a plain-text fallback behind a setting for one release, and test sending heavily.
5. **Mentions and emoji pickers** are tied to the textarea today; moving them is the largest chat change.
6. **Accessibility.** A rich editor needs a real `role="textbox"` with a name, a labelled toolbar and keyboard reachability. Built in from phase 1.

## Open choices (my defaults in bold)

1. Library: **Tiptap 3** vs Lexical.
2. Chat in the same release: **notes first, chat right after, one push each**, vs both at once.
3. Plain-text fallback for chat for one release: **yes**.
4. Tables in chat: **no**. Headings in chat: **no**.
5. Image paste into notes (as an upload): **later**; links only for now.
