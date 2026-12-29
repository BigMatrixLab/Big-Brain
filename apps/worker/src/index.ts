/**
 * Cron schedule (UTC) to API jobs. Dhaka is UTC+6:
 *   0 12 * * 4   Thursday 18:00 Log Book filled from each person's cards
 *   0 4 * * 5    Friday 10:00   Log Book reminder emails
 *   * * * * *    every minute   meeting join alerts (10 and 5 minutes before, for meetings held in a Big Brain room)
 *   *\/5 * * * *  every 5 min    meeting reminders, card due and overdue notices, funding call deadlines (09:00 to 10:00),
 *                                chat reminders, scheduled deactivations (from 18:00 on the last working day),
 *                                the GitHub repository list (once an hour), waiting email and push
 *   0 18 * * *   daily 00:00    housekeeping (expired sessions, stale push subscriptions)
 */
interface Env {
  API: Fetcher;
  CRON_SECRET: string;
}

export const JOBS: Record<string, string[]> = {
  "0 12 * * 4": ["logbook-autofill"],
  "0 4 * * 5": ["logbook-reminder"],
  "* * * * *": ["meeting-alerts"],
  "*/5 * * * *": ["meeting-reminders", "chat-reminders", "scheduled-messages", "card-due", "fund-deadlines", "document-expiry", "scheduled-deactivations", "git-sync", "outbox"],
  "0 18 * * *": ["housekeeping"],
};

export default {
  async scheduled(event, env, ctx) {
    for (const job of JOBS[event.cron] ?? []) {
      ctx.waitUntil(
        env.API.fetch(`https://big-brain.internal/api/internal/jobs/${job}`, {
          method: "POST",
          headers: { "x-cron-secret": env.CRON_SECRET },
        }).then(async (res) => {
          if (!res.ok) console.error(`job ${job} failed with ${res.status}: ${await res.text()}`);
        }),
      );
    }
  },
} satisfies ExportedHandler<Env>;
