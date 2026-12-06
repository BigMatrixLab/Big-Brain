import type { ModuleSeed } from "../types";
import { leave } from "./leave";
import { logbook } from "./logbook";
import { meetings } from "./meetings";
import { notifications } from "./notifications";
import { projects } from "./projects";

/**
 * Live demo data: dated from the real clock at seed time (not from FIXTURE_NOW), so Home, Meetings, Leave,
 * the dashboards and the Log Book have content for today and this week.
 *
 * Kept apart from `seeds` on purpose: the tests count the fixture rows, and these are only for local review.
 * Loaded by `pnpm setup:local` (after the fixtures) and by `pnpm seed:live` (into the running local database).
 * Every id starts with "live" (or a "_live_" part), and every statement is an insert-or-replace, so loading twice is safe.
 */
export const liveSeeds: [string, ModuleSeed][] = [
  ["live-projects", projects],
  ["live-meetings", meetings],
  ["live-leave", leave],
  ["live-logbook", logbook],
  ["live-notifications", notifications],
];
