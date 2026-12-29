# 0024. A note's pictures are named by file id in its Markdown

- **Status:** Accepted
- **Date:** 2026-12-29

## Context

Project notes are Markdown. Files are private and opened with signed links that live five minutes, so a link cannot be saved in the text. A note can be locked to a few people, Admins and Superadmins excluded, and its pictures must be just as private.

## Decision

1. A stored picture is written as `![name](bb-file:<file id>)`. The browser asks for a signed link each time it shows one.
2. `project_note_images` ties a file to a note. The API writes the row in the same batch as the save that first names the picture, and only when the person saving uploaded it. Pasting someone else's file id in a note opens nothing.
3. Who may open the file follows the note at that moment: locking, unlocking, deleting or leaving the project takes effect at once. The uploader always can.
4. The storage export leaves out pictures of locked notes.
5. PNG, JPG, WebP and GIF only, up to 10 MB. No SVG, which can carry script.

## Consequences

- Markdown copied out of the app keeps the `bb-file:` address, which other programs cannot show.
- Text copied to another note shows its pictures there only to people who can open the first note.
- A picture taken out of a note stays stored, because older versions show it. A picture uploaded and never saved stays stored too, for its uploader only.
- Migration `0046_note_images` adds one table.
