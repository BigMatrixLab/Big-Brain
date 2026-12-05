/**
 * Cron schedule (UTC) to API jobs. Dhaka is UTC+6:
 *   0 4 * * 5    Friday 10:00   Log Book reminder emails
 *   *\/5 * * * *  every 5 min    meeting reminders, card due and overdue notices, funding call deadlines (09:00 to 10:00),
 *                                scheduled deactivations (from 18:00 on the last working day)
 *   0 * * * *    every hour    activity-digest: hourly Superadmin activity email; at 18:00 Dhaka also the daily digest,
 *                                library documents expiring in 30 days and the storage warning
 *   0 18 * * *   daily 00:00    housekeeping (expired sessions, stale push subscriptions)
 */
interface Env {
  API: Fetcher;
  CRON_SECRET: string;
}

export const JOBS: Record<string, string[]> = {
  "0 4 * * 5": ["logbook-reminder"],
  "*/5 * * * *": ["meeting-reminders", "card-due", "fund-deadlines", "scheduled-deactivations"],
  "0 * * * *": ["activity-digest"],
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
