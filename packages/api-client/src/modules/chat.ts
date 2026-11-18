import type { Http } from "../http";
import { mockList, viewer } from "../mock/transport";

// The chat module's API. Add methods to ChatApi, then implement them in both
// the mock (in-memory, using ../mock/transport helpers) and http versions.

export interface ChatApi {
  /** Unread messages across the signed-in person's channels and DMs, for the nav badge. */
  unreadCount(): Promise<number>;
}

// ---------- Mock ----------

const UNREAD_BY_PERSON: Record<string, number> = {
  usr_misbah: 4,
  usr_farhan: 7,
  usr_tanvir: 2,
  usr_nadia: 12,
};

export function mockChatApi(): ChatApi {
  return {
    unreadCount: () =>
      mockList(
        () => UNREAD_BY_PERSON[viewer().id] ?? 1,
        () => 0,
      ),
  };
}

// ---------- HTTP ----------

export function httpChatApi(http: Http): ChatApi {
  return {
    unreadCount: () => http.get<{ count: number }>("/v1/conversations/unread-count").then((r) => r.count),
  };
}
