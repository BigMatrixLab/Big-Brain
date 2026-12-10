import type { ChatPerson, ChatPresence } from "@big-brain/types";

/*
 * Pure text rules shared with the web app's mock (packages/api-client/src/modules/chat.ts).
 * Kept in step with it: the mock is the spec for how handles, mentions and emoji-only messages work.
 */

/** The bot that posts reminders and card updates. */
export const BOT_ID = "bot_bigbrain";
export const BOT: ChatPerson = {
  id: BOT_ID,
  name: "Big-Matrix Ops",
  role: { id: "role_bot", name: "Bot", color: "#64748b", defaultLevel: "member" },
  handle: "bigbrain",
  presence: "online",
};

/** Fixed presence for the demo data (SEED_DEMO), as in the mock. */
export const DEMO_PRESENCE: Record<string, ChatPresence> = {
  usr_farhan: "online",
  usr_misbah: "online",
  usr_nadia: "online",
  usr_rafi: "online",
  usr_ayesha: "online",
  usr_tanvir: "online",
  usr_monir: "away",
  usr_karim: "away",
  usr_tahmina: "away",
  usr_sadia: "away",
};

const HONORIFICS = new Set(["dr", "mr", "mrs", "ms", "md", "prof", "engr"]);

/** The mention handle for a person: their first name without a title. "Dr Monir Uddin" -> "Monir". */
export function handleFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.find((w) => !HONORIFICS.has(w.replace(/\.$/, "").toLowerCase())) ?? words[0] ?? "";
}

/** Finds "@Handle" mentions of the given people and groups, and "@everyone". */
export function parseMentions(
  text: string,
  candidates: { id: string; name: string }[],
  groups: { handle: string; memberIds: string[] }[] = [],
): { ids: string[]; everyone: boolean } {
  const ids = new Set<string>();
  let everyone = false;
  for (const match of text.matchAll(/(?:^|[^\p{L}\p{N}_])@([\p{L}\p{N}_.-]+)/gu)) {
    const handle = (match[1] ?? "").replace(/[.-]+$/, "").toLowerCase();
    if (handle === "everyone") everyone = true;
    const person = candidates.find((p) => handleFor(p.name).toLowerCase() === handle);
    if (person) ids.add(person.id);
    // A group mention reaches each of its members.
    for (const id of groups.find((gr) => gr.handle === handle)?.memberIds ?? []) ids.add(id);
  }
  return { ids: [...ids], everyone };
}

/** True for a message made only of emoji ("thumbs up", "two cups"). Digits and letters do not count. */
export function isEmojiOnly(text: string): boolean {
  const stripped = text.replace(/[\s‍️\u{1F3FB}-\u{1F3FF}]/gu, "");
  if (!stripped) return false;
  return /^\p{Extended_Pictographic}+$/u.test(stripped);
}

/** Channel names: lowercase letters, numbers and dashes, 2 to 40 characters. */
export function channelNameProblem(name: string): string | null {
  if (name.length < 2) return "Use at least 2 characters.";
  if (name.length > 40) return "Use 40 characters or fewer.";
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) return "Use lowercase letters, numbers and dashes only, for example lab-hiring.";
  return null;
}
