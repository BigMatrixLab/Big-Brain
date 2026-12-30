import type { Project, ProjectNotice } from "@big-brain/types";

/** Unread notifications by project: those about its cards and those from its chat channel. */
export function noticesByProject(notices: readonly ProjectNotice[], projects: readonly Pick<Project, "id" | "chat">[]): Map<string, ProjectNotice[]> {
  const ofChannel = new Map(projects.map((p) => [p.chat.channelId, p.id]));
  const out = new Map<string, ProjectNotice[]>();
  for (const notice of notices) {
    const url = new URL(notice.link, "https://app.invalid");
    const id = url.pathname.startsWith("/chat/") ? ofChannel.get(url.searchParams.get("c") ?? "") : url.searchParams.get("id");
    if (id) out.set(id, [...(out.get(id) ?? []), notice]);
  }
  return out;
}
