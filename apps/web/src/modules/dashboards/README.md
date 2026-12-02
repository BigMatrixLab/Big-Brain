# dashboards

Entity Dashboards: combined dashboard with entity filter.

Frontend screens and components for this module.

## Drill-down: every number opens the list behind it

Links are built in `lib/drilldown.ts`. A number the viewer cannot open stays plain text (the Dashboard is Admin and up; Approvals waiting exists only for Superadmins). The target page reads its filter from the address, shows a chip with a remove button, and keeps the state in the URL.

| Number | URL | Filter the page applies |
| --- | --- | --- |
| Active projects | `/projects/?status=active` | Projects list, Active tab (`?status=archived` for the other) |
| Overdue cards (stat card) | `#overdue-cards` on the Dashboard | The Overdue table below is the cross-project list; there is no cross-project card list elsewhere |
| Overdue (per project row) | `/projects/board/?id=<project>&filter=overdue` | Board Due filter "Overdue" (`soon` and `none` also read); chip "Due: Overdue" |
| Open cards (per project row) | `/projects/board/?id=<project>` | The board, unfiltered |
| Log Book this week (submitted of expected) | `/logbook/team/?week=<Sunday YYYY-MM-DD>&status=submitted` | Team grid rows whose state that week is `submitted` (`late`, `missing`, `open` also read); `week` defaults to the current week; chip "Week 48: Submitted" |
| Meetings (next 7 days) | `/meetings/?filter=next7` | Every meeting from the start of today to 7 days from now (same window as the Dashboard), ended ones included. Calls `GET /me/meetings?show=all` (new, Admins only), because the page otherwise lists only your own meetings; chip "Meetings: Every meeting, today and the next 7 days" |
| Team (active people) | `/people/?status=active` | People list, Status select |
| Approvals waiting | `/finance/requests/?tab=approvals` | Approvals tab (Superadmin) |

Left plain, on purpose:

- Last week's "missing" and "late" tags and the weekly bars inside the Log Book card: the whole card is one link, and links cannot nest.
- The Projects by status donut, the mini charts and the Meetings per day bars: charts, not counts of a list.
- Fund budget figures: the fund card already has View all that opens the fund.

Every linked number has an accessible name such as "12 overdue cards, open the list" (`StatCard` takes `linkLabel`).
