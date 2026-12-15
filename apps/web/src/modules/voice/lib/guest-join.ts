import type { GuestJoinResult, GuestMeetingInfo, Person } from "@big-brain/types";

/*
 * Logic of the public guest join page, kept apart from React so it can be tested.
 */

export const GUEST_POLL_MS = 3000;

/** What the page shows for a link, from what the server said about the meeting. */
export type JoinStage = "form" | "ended" | "early";

export function stageOf(info: Pick<GuestMeetingInfo, "state">): JoinStage {
  return info.state === "ended" ? "ended" : info.state === "early" ? "early" : "form";
}

/** "Enter your name." for an empty name; undefined when it is fine. */
export function nameProblem(name: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return "Enter your name so the others know who you are.";
  if (trimmed.length > 60) return "Use 60 characters or fewer.";
  return undefined;
}

export function passwordProblem(password: string, needed: boolean): string | undefined {
  return needed && !password ? "Enter the meeting password. The host can tell you it." : undefined;
}

const storageKey = (code: string) => `bb-guest:${code}`;

interface Stored {
  token: string;
  name: string;
}

/** The guest's token for this link, kept for the tab so a reload goes back in without asking again. */
export function loadSession(storage: Pick<Storage, "getItem">, code: string): Stored | null {
  try {
    const raw = storage.getItem(storageKey(code));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Stored>;
    return typeof value.token === "string" && typeof value.name === "string" ? { token: value.token, name: value.name } : null;
  } catch {
    return null;
  }
}

export function saveSession(storage: Pick<Storage, "setItem">, code: string, result: Pick<GuestJoinResult, "guestToken" | "name">): void {
  try {
    storage.setItem(storageKey(code), JSON.stringify({ token: result.guestToken, name: result.name } satisfies Stored));
  } catch {
    // Private browsing: the guest simply enters the details again after a reload.
  }
}

export function clearSession(storage: Pick<Storage, "removeItem">, code: string): void {
  try {
    storage.removeItem(storageKey(code));
  } catch {
    // Nothing stored.
  }
}

/**
 * The guest as the room views expect a person. Only id and name are used in the room; the rest are inert values
 * (a guest has no role, no entities and no account).
 */
export function guestPerson(result: Pick<GuestJoinResult, "guestId" | "name">): Person {
  return {
    id: result.guestId,
    name: result.name,
    email: "",
    role: { id: "guest", name: "Guest", color: "", defaultLevel: "member" },
    level: "member",
    entityIds: [],
    status: "active",
    logBookExempt: true,
    twoFactorEnabled: false,
    joinedAt: new Date(0).toISOString(),
  };
}
