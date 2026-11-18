# Testing

| Level | Tool | Where | What |
| --- | --- | --- | --- |
| Unit | Vitest | next to the code | Business rules: Log Book weeks, late marking, finance totals, permissions helpers, reference numbers |
| API | Vitest with `@cloudflare/vitest-pool-workers` | `apps/api` | Every endpoint against a local D1, including permission checks |
| Durable Objects | Same | `apps/api` | Chat message storage, broadcast, Clear Clutter flags, Dispatcher chunking |
| End to end | Playwright | `tests/e2e` | Critical flows in a real browser |

## Must-have tests

- **Permissions:** every endpoint tested as Member, Admin, Superadmin, and as a Member outside the project. Private channels and DMs refused to Superadmins.
- **Log Book:** week boundaries in Asia/Dhaka, Thursday 23:59 deadline, late marking, CEO exempt, one reminder per missing week.
- **Finance:** integer poisha sums, budget head remaining, overspend warning, closed months refuse changes, every change writes history and audit rows.
- **Documents:** reference numbers never repeat, issued documents cannot be edited, revisions link to the previous version.
- **Auth:** invite expiry, temporary password works once and forces a change, 2FA required for Admins, sign-in lockout.
- **Soft delete:** deleted items disappear from lists, appear in Trash and restore cleanly.

## End-to-end flows

1. Invite, accept, set password, set up 2FA
2. Create project, board, list, card; assign and move it
3. Send a chat message with a file; reply in a thread; toggle Clear Clutter
4. Write and submit a Log Book entry
5. Expense request: submit, approve, mark paid; check it appears in the fund sheet
6. Issue a payslip and verify it with the QR page
