# Project Notes tab: plan

Status: plan only, nothing built. Branch to use: new branch off `main`.

## What it is

A **Notes** tab on every project (after Files, before Meetings). People paste Markdown, give the note a title, and it shows up rendered: headings, lists, tables, task lists, code, links, images by link. Notes are per project and visible to project members.

## Rules (decided, change if wrong)

- Who can read: every project member, Admins and Superadmins (same as the Files tab).
- Who can write: any project member creates a note; the author edits and deletes their own; Admins and Superadmins edit and delete any.
- A note = title (required, max 120) + Markdown body (max 100,000 characters) + pinned flag.
- Nothing is hard-deleted: `deleted_at` and `deleted_by`. Deleting shows an Undo toast.
- Every edit writes a history row in the same batch, so an older version can be restored (project rule for tables with history).
- No raw HTML in notes. Scripts and HTML tags are shown as text. Links open in a new tab with `noopener`. Only `http`, `https`, `mailto` links.
- Images by link only (no upload in v1). Uploads can reuse the project Files later.
- Notes are not editable by two people at once in v1: last save wins, and the editor warns "This note changed since you opened it. Reload to see it." (version number check).

## Screens

1. **List** (left column, about 280px; on phone a full-screen list): search box, pinned first, then newest edited. Each row: title, first line of text, author, "Edited 2 hours ago". Empty state: icon, "No notes yet", "Paste Markdown or write a note for this project.", action "New note".
2. **Reader** (right): title, byline, rendered Markdown, buttons Edit, Copy Markdown, Pin, Delete. Table of contents for notes with 3+ headings.
3. **Editor**: title field, large text area (mono font), live preview (side by side on desktop, a Write / Preview switch on phone). Save is the one amber button.
4. **Paste to create**: pasting Markdown anywhere on the Notes tab (not inside a field) creates a draft note. Title is taken from the first `# Heading`, else the first line. Also: drop a `.md` or `.txt` file on the tab to create a note from it (read in the browser, max 1 MB). Pasting formatted text from a web page converts it to Markdown (headings, bold, links, lists) before the draft opens.
5. Loading (skeleton), error (what happened, Retry), empty states for list and reader. Works in Standard light, dark and FUI, tokens only.

## How the "parse automatically" works

- Stored as **raw Markdown text**. Rendered in the browser; the server never parses (10 ms CPU limit).
- Renderer: `react-markdown` + `remark-gfm` (tables, task lists, strikethrough, autolinks), HTML disabled, loaded with `next/dynamic` so only the Notes tab pays for it. Styled with the same `.bb-md__*` look the chat uses, extended for headings, tables, task lists, blockquotes, code blocks and horizontal rules.
- Task lists (`- [ ]`) are checkable by members in the reader; ticking saves the change as an edit.
- Code blocks get a Copy button. No syntax highlighting in v1 (keeps the bundle small).

## Data and API

New table `project_notes`: `id`, `project_id`, `title`, `body`, `pinned`, `version`, `created_by`, `created_at`, `updated_by`, `updated_at`, `deleted_at`, `deleted_by`. History table `project_note_history` (note id, version, title, body, edited_by, edited_at). Migration `0024_project_notes.sql`. Index on `(project_id, deleted_at, pinned, updated_at)`.

Endpoints (all check session, project membership, level):
- `GET /v1/projects/:id/notes` : list (id, title, preview 160 chars, pinned, author, dates). Body not sent in the list.
- `GET /v1/projects/:id/notes/:noteId` : full note.
- `POST /v1/projects/:id/notes` : create.
- `PATCH /v1/projects/:id/notes/:noteId` : edit (title, body, pinned) with `expectedVersion`; 409 `conflict` if stale. Writes history in the same `db.batch()`.
- `DELETE /v1/projects/:id/notes/:noteId` : soft delete; `POST .../restore` for Undo.
- `GET /v1/projects/:id/notes/:noteId/history` and restore-version: Admin and author only (phase 4, can slip).
- Audit log: note delete by someone other than the author. A project activity entry on create, edit and delete.
- Zod bodies in `packages/validation`, types in `packages/types`, client in `packages/api-client` (HTTP and mock, so demo mode works).

## Phases

| # | Phase | Work | Owner files |
|---|---|---|---|
| 1 | Contract | types, validation, migration, schema, API client interface | `packages/types`, `validation`, `db`, `database/migrations` |
| 2 | API | routes, service, history, activity, permission tests (Member, Admin, Superadmin, non-member) | `apps/api/src/modules/projects/notes-*` |
| 3 | Client | HTTP and mock implementations, tests | `packages/api-client` |
| 4 | UI | tab, list, reader, editor, paste and file drop, Markdown renderer, CSS | `apps/web/src/modules/projects/components/notes/`, `packages/design-system` |
| 5 | Polish | task-list ticking, TOC, pinned, search, version-conflict banner, history view | same |
| 6 | Verify | Chromium desktop and phone, all 3 themes, real paste test, docs (`docs/07-api`, `docs/08-database`), CHANGELOG | |

Phases 2, 3 and 4 run in parallel once phase 1 is merged into the branch.

## Tests

- API: permissions for all four viewer kinds, stale `expectedVersion` gives 409, soft delete and restore, history row written, body size limit, list excludes deleted.
- Renderer: tables, task lists, nested lists, fenced code, `<script>` and `javascript:` links shown as text or dropped, very long lines.
- Paste: heading becomes title, no heading falls back to first line, `.md` drop, 1 MB limit, HTML paste converts to Markdown.
- Browser: paste a real `.md` file into the tab, see it rendered, edit, reload, delete and Undo.

## Open choices (my defaults in bold)

1. Markdown library: **react-markdown + remark-gfm** vs extending our own chat parser (own parser = no dependency, but headings, tables and nesting are real work).
2. Image uploads inside notes: **links only in v1**, upload later through project Files.
3. Live co-editing: **no**, version check only.
4. Per-note visibility (private notes): **yes, added later**. The author can lock a note to chosen project members; Admins and Superadmins cannot see a locked note unless chosen.
5. Folders or tags for notes: **no**, pinned and search only.

## Size

About 25 new files, none over 500 lines. Roughly 1 migration, 7 endpoints, 5 components, 1 renderer.
