import type { Meeting } from "@big-brain/types";

/*
 * The iCalendar builder lives in @big-brain/shared so the API's calendar feed
 * uses the same code. Kept here so meeting pages import it as before.
 */
export { buildIcs, icsEscape, icsFileName, icsFold, icsTimestamp, type IcsOptions } from "@big-brain/shared";

export type IcsMeeting = Pick<
  Meeting,
  "id" | "title" | "start" | "end" | "kind" | "place" | "link" | "agenda" | "status" | "organizer" | "updatedAt"
>;
