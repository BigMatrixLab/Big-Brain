/** Chat slash commands: typing "/" at the start of an empty-looking message opens this list. */

export type SlashCommandId = "poll" | "gif" | "meme" | "secret" | "urgent" | "schedule" | "groups" | "huddle" | "remind" | "meeting" | "card" | "improve";

export interface SlashCommand {
  id: SlashCommandId;
  /** Typed after the slash, lowercase. */
  name: string;
  help: string;
}

export const SLASH_COMMANDS: readonly SlashCommand[] = [
  { id: "poll", name: "poll", help: "Ask the channel a question" },
  { id: "meme", name: "meme", help: "Send a meme" },
  { id: "gif", name: "gif", help: "Send a GIF" },
  { id: "secret", name: "secret", help: "Choose who can see your next message" },
  { id: "schedule", name: "schedule", help: "Write a message now and send it later" },
  { id: "groups", name: "groups", help: "Make or change a group you can @mention" },
  { id: "remind", name: "remind", help: "Set a reminder for yourself" },
  { id: "meeting", name: "meeting", help: "Schedule a meeting with this channel's people" },
  { id: "card", name: "card", help: "Create a card on this project's board" },
  { id: "huddle", name: "huddle", help: "Start a voice meeting or join the one in progress" },
  { id: "improve", name: "improve", help: "Fix the grammar and polish your message, then send it" },
  { id: "urgent", name: "urgent", help: "Notify everyone about your next message, even if they muted this" },
];

/** "/po" gives ["poll"]. Null when the text is not a command being typed (it must be only "/" and letters). */
export function slashQuery(text: string): string | null {
  const match = /^\/([a-z]*)$/i.exec(text.trim());
  return match ? (match[1] ?? "").toLowerCase() : null;
}

export function matchCommands(query: string, available: ReadonlySet<SlashCommandId>): SlashCommand[] {
  return SLASH_COMMANDS.filter((c) => available.has(c.id) && c.name.startsWith(query));
}

/** "/improve hello wrold" gives "hello wrold": the message to fix and polish before it is sent. Null when the text does not start with the command. */
export function improveBody(text: string): string | null {
  const match = /^\/improve\s+([\s\S]*\S)\s*$/i.exec(text);
  return match ? (match[1] ?? null) : null;
}
