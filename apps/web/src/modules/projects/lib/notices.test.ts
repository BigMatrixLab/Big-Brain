import { expect, it } from "vitest";
import type { ProjectNotice } from "@big-brain/types";
import { noticesByProject } from "./notices";

const notice = (id: string, link: string): ProjectNotice => ({ id, kind: "mention", title: id, link, createdAt: "2026-11-18T04:00:00.000Z" });
const project = (id: string, channelId: string) => ({ id, chat: { channelId, recentMessageCount: 0, lastMessageAt: null } });

it("files cards by their project and messages by the project's channel", () => {
  const found = noticesByProject(
    [notice("card", "/projects/board/?id=prj_a&card=A-1"), notice("chat", "/chat/?c=ch_a"), notice("reminder", "/chat/?c=ch_b&m=5"), notice("other", "/chat/?c=dm_x")],
    [project("prj_a", "ch_a"), project("prj_b", "ch_b")],
  );
  expect([...found].map(([id, list]) => [id, list.map((n) => n.id)])).toEqual([
    ["prj_a", ["card", "chat"]],
    ["prj_b", ["reminder"]],
  ]);
});
