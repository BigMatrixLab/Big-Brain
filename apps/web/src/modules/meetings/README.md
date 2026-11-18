# meetings

Meetings (HANDOFF.md page 13). Times are shown and typed in Dhaka time and sent to the API as UTC.

- `pages/meetings-page.tsx`, `/meetings/`: today on a TimeRail, then Upcoming or Past by day, a project filter (`?view=past&project=`), quick Yes, No and Maybe, and "New meeting" for Leads, Admins and Superadmins.
- `pages/meeting-page.tsx`, `/meetings/view/?id=`: details, Join, Add to calendar (.ics built in the browser), answer, people and attendance, agenda, shared notes with auto-save, action items with Undo, Edit and Cancel for the organiser, the project's Lead and Admins.
- `components/meeting-form-sheet.tsx`: create and edit, with a busy-invitee warning from `api.meetings.busy`.
- `lib/`: pure helpers with tests (Dhaka time input, grouping by day, form validation, .ics).

Not built yet: recurrence (daily, weekly, monthly) from the feature plan.
