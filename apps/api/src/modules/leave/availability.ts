import type { Db } from "@big-brain/db";
import type { LeaveAvailability } from "@big-brain/types";
import { loadPeople } from "../../common/people";
import type { Viewer } from "../../common/session";
import { leaveForPeople } from "./service";

/**
 * Who among some people is on approved leave between two days, and who is deactivated, for the warnings in
 * the meeting and card forms. Redacted the same for every viewer: name and days only, never the type or reason.
 * Unknown ids are ignored; people who are deactivated are listed apart. (about 6 queries)
 */
export async function leaveAvailability(db: Db, viewer: Pick<Viewer, "id" | "level">, userIds: readonly string[], from: string, to: string): Promise<LeaveAvailability> {
  const people = await loadPeople(db, "", userIds);
  const known = userIds.filter((id) => people.has(id));
  const inactive = known.filter((id) => people.get(id)?.status === "deactivated");
  const active = known.filter((id) => !inactive.includes(id));
  // Only approved days are read, whoever asks: pending requests never count as off.
  const leave = await leaveForPeople(db, viewer, active, from, to);
  const onLeave = active.flatMap((id) => {
    const days = leave.get(id)?.days ?? [];
    return days.length > 0 ? [{ userId: id, name: people.get(id)?.name ?? "", days }] : [];
  });
  return { from, to, onLeave, inactive };
}
