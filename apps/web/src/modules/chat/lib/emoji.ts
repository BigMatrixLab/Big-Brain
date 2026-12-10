import { getEmojiGroups } from "./emoji-full";

/** Emoji offered in the picker and by ":name" in the composer. Quick reactions come first. */
export interface EmojiEntry {
  char: string;
  name: string;
  /** Extra words people type: ":tea" finds ☕. */
  keywords?: string[];
}

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "🎉", "👀", "🙏"];

export const EMOJI: EmojiEntry[] = [
  { char: "👍", name: "thumbs_up", keywords: ["yes", "ok", "+1", "like"] },
  { char: "❤️", name: "heart", keywords: ["love"] },
  { char: "😂", name: "joy", keywords: ["laugh", "lol"] },
  { char: "🎉", name: "tada", keywords: ["party", "celebrate", "congrats"] },
  { char: "👀", name: "eyes", keywords: ["look", "watching"] },
  { char: "🙏", name: "pray", keywords: ["thanks", "please"] },
  { char: "👏", name: "clap", keywords: ["applause", "bravo"] },
  { char: "🔥", name: "fire", keywords: ["hot", "great"] },
  { char: "✅", name: "check", keywords: ["done", "yes"] },
  { char: "🙌", name: "raised_hands", keywords: ["hooray"] },
  { char: "😊", name: "smile", keywords: ["happy"] },
  { char: "🙂", name: "slight_smile", keywords: ["happy"] },
  { char: "😅", name: "sweat_smile", keywords: ["oops"] },
  { char: "🤔", name: "thinking", keywords: ["hmm"] },
  { char: "😮", name: "wow", keywords: ["surprised"] },
  { char: "😢", name: "cry", keywords: ["sad"] },
  { char: "😎", name: "cool", keywords: ["sunglasses"] },
  { char: "🤝", name: "handshake", keywords: ["deal", "agree"] },
  { char: "💪", name: "muscle", keywords: ["strong"] },
  { char: "👌", name: "ok_hand", keywords: ["perfect"] },
  { char: "👋", name: "wave", keywords: ["hello", "bye"] },
  { char: "🚀", name: "rocket", keywords: ["ship", "launch"] },
  { char: "💯", name: "hundred", keywords: ["perfect"] },
  { char: "⭐", name: "star" },
  { char: "💡", name: "bulb", keywords: ["idea"] },
  { char: "📌", name: "pushpin", keywords: ["pin"] },
  { char: "📎", name: "paperclip", keywords: ["file"] },
  { char: "📅", name: "calendar", keywords: ["date", "meeting"] },
  { char: "⏰", name: "alarm", keywords: ["late", "time"] },
  { char: "☕", name: "tea", keywords: ["cha", "coffee", "break"] },
  { char: "🍛", name: "curry", keywords: ["lunch", "biryani", "kacchi"] },
  { char: "🏏", name: "cricket" },
  { char: "🌧️", name: "rain", keywords: ["monsoon", "weather"] },
  { char: "🇧🇩", name: "bangladesh", keywords: ["flag"] },
  { char: "🐛", name: "bug" },
  { char: "🛠️", name: "tools", keywords: ["fix", "build"] },
  { char: "❌", name: "x", keywords: ["no", "wrong"] },
  { char: "⚠️", name: "warning" },
];

/** Emoji whose name or keywords start with the query, then those that contain it. Curated ones come first. */
export function searchEmoji(query: string, limit = 8): EmojiEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return EMOJI.slice(0, limit);
  const words = (e: EmojiEntry) => [e.name, ...(e.keywords ?? [])];
  // The full set may not have loaded yet; the curated list answers meanwhile.
  const seen = new Set(EMOJI.map((e) => e.char));
  const pool = [...EMOJI];
  for (const group of getEmojiGroups() ?? []) {
    for (const e of group.items) if (!seen.has(e.char)) pool.push(e);
  }
  const starts = pool.filter((e) => words(e).some((w) => w.startsWith(q)));
  const contains = pool.filter((e) => !starts.includes(e) && words(e).some((w) => w.includes(q)));
  return [...starts, ...contains].slice(0, limit);
}
