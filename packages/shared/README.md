# @big-brain/shared

Pure helpers and constants shared by the web app, the API and the cron worker. No runtime dependencies.

- `money.ts`: integer poisha to taka with lakh grouping (`৳1,25,000.00`), compact lakh and crore, parsing typed amounts.
- `time.ts`: Dhaka formatting ("Thu 20 Nov 2026", 24-hour times), relative times, Dhaka day keys.
- `log-book.ts`: Log Book weeks (Sunday to Thursday, due Friday 10:00 Dhaka) and late marking.
