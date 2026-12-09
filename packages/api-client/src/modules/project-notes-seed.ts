/** Demo notes for the mock. The first is long so the Markdown renderer shows every element. */
export const LONG_NOTE_TITLE = "Sprint 12 plan and API notes";

export const LONG_NOTE_BODY = `# Sprint 12 plan and API notes

Goals for the sprint and the API shape we agreed on. See the [project board](https://example.com/board) for cards.

## Goals

- Ship the **Notes** tab to the whole team
- Fix the *flaky* upload retry
- Write the handover doc

### Tasks

- [x] Agree the data model
- [x] Write the migration
- [ ] Build the list and reader
- [ ] Run the cross-browser check

## Endpoints

| Method | Path | Who |
| --- | --- | --- |
| GET | /v1/projects/:id/notes | Members |
| POST | /v1/projects/:id/notes | Members |
| PATCH | /v1/projects/:id/notes/:noteId | Author, Admin |

## Example call

\`\`\`ts
const note = await api.projects.notes.create("prj_scriptor", {
  title: "Standup",
  body: "- [ ] Reply to Nadia",
});
\`\`\`

> Last save wins unless the version check fails.

Use \`expectedVersion\` on every edit.
`;

export const SHORT_NOTE_TITLE = "Staging login";
export const SHORT_NOTE_BODY = "Use the shared **QA account** on staging. Ask the Lead for the password, never paste it here.";
