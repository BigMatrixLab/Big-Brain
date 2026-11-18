# meetings

Meetings (HANDOFF.md page 13). Times are shown and typed in Dhaka time and sent to the API as UTC. There is no RSVP (feature plan): invitees are told, and the organiser records attendance.

- `pages/meetings-page.tsx`, `/meetings/`: today on a TimeRail, then Upcoming or Past by day, a project filter (`?view=past&project=`), repeat words on occurrences, and "New meeting" for Leads, Admins and Superadmins.
- `pages/meeting-page.tsx`, `/meetings/view/?id=`: details (with "Weekly on Sunday" for series), Join, Add to calendar (.ics built in the browser), people and attendance, agenda, notes with auto-save, action items with Undo, Edit and Cancel. Notes, action items, edit and cancel are for the organiser, the project's Lead and Admins; assignees check off their own items.
- `components/meeting-form-sheet.tsx`: create and edit, with repeat (daily, weekly, monthly, custom), "This meeting" or "This and following" for series, and a busy-invitee warning from `api.meetings.busy`.
- `lib/`: pure helpers with tests (Dhaka time input, grouping by day, form validation, repeat rules in words, .ics).
