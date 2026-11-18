# Testing

- Unit tests sit next to the code (`*.test.ts`), run with Vitest.
- API tests run against the Workers runtime locally with `@cloudflare/vitest-pool-workers` and a local D1.
- Every endpoint has permission tests for Member, Admin and Superadmin, and for a member outside the project.
- Finance: test that totals, budget head remaining amounts and closed months are correct, using integer poisha.
- Log Book: test week boundaries (Sunday to Thursday, Asia/Dhaka), late marking, and that the CEO is exempt.
- End-to-end tests live in `tests/e2e` and cover the critical flows: invite and first sign-in, 2FA setup, creating a project and card, sending a chat message, submitting a Log Book entry, an expense request from submit to paid, issuing a document.
- A pull request that changes behaviour adds or updates tests.
