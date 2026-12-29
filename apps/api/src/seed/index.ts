import { seed as audit } from "../modules/audit/seed";
import { seed as chat } from "../modules/chat/seed";
import { seed as documents } from "../modules/documents/seed";
import { seed as finance } from "../modules/finance/seed";
import { seed as fundTracker } from "../modules/fund-tracker/seed";
import { seed as gitOrganizer } from "../modules/git-organizer/seed";
import { seed as leave } from "../modules/leave/seed";
import { seed as logbook } from "../modules/logbook/seed";
import { seed as meetings } from "../modules/meetings/seed";
import { seed as notifications } from "../modules/notifications/seed";
import { seed as people } from "../modules/people/seed";
import { seed as projects } from "../modules/projects/seed";
import { seed as voice } from "../modules/voice/seed";
import { seedAccounts } from "./accounts";
import type { ModuleSeed } from "./types";

/** Every module's demo data, in the order it is written. */
export const seeds: [string, ModuleSeed][] = [
  ["accounts", seedAccounts],
  ["people", people],
  ["projects", projects],
  ["chat", chat],
  ["voice", voice],
  ["meetings", meetings],
  ["logbook", logbook],
  ["leave", leave],
  ["finance", finance],
  ["fund-tracker", fundTracker],
  ["git-organizer", gitOrganizer],
  ["documents", documents],
  ["notifications", notifications],
  ["audit", audit],
];
