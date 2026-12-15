/**
 * Two short answers offered as buttons on a chat notification, chosen by plain rules from the message text.
 * No AI and no network: this runs while a message is being posted. English only for now.
 */
const THANKS = /\b(thanks|thank you|thx|much appreciated|appreciate it)\b/i;
const DONE = /\b(done|finished|completed|shipped|deployed|fixed|merged|ready)\b/i;
const ASKING_TIME = /\b(when|what time|how long|eta)\b/i;
const PLEASE = /\b(please|pls|can you|could you|would you|will you|need you to|kindly)\b/i;

export function quickReplies(text: string): [string, string] {
  const t = text.trim();
  if (THANKS.test(t)) return ["You're welcome", "Anytime"];
  if (ASKING_TIME.test(t) && t.includes("?")) return ["Give me a few minutes", "Will update you soon"];
  if (t.includes("?")) return ["Yes", "No"];
  if (PLEASE.test(t)) return ["On it", "Okay"];
  if (DONE.test(t)) return ["Great, thanks", "Nice work"];
  return ["Okay", "Thanks"];
}
