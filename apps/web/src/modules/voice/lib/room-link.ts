/*
 * A Big Brain room as a meeting's online link (plan, section 2): Meetings can use
 * the project channel's room instead of an outside call link.
 */

function currentOrigin(): string {
  return typeof location === "undefined" ? "https://big-brain.invalid" : location.origin;
}

/** The project channel's room: "prj_scriptor" to "ch_scriptor" (same rule as the API). */
export function projectRoomId(projectId: string): string {
  return `ch_${projectId.replace(/^prj_/, "")}`;
}

export function roomLink(roomId: string, origin: string = currentOrigin()): string {
  return `${origin}/voice/?room=${encodeURIComponent(roomId)}`;
}

/** The room id when a link points at a room on this Big Brain, else null. */
export function roomIdFromLink(link: string | null | undefined, origin: string = currentOrigin()): string | null {
  if (!link) return null;
  try {
    const url = new URL(link);
    if (url.origin !== origin || url.pathname.replace(/\/$/, "") !== "/voice") return null;
    return url.searchParams.get("room") || null;
  } catch {
    return null;
  }
}
