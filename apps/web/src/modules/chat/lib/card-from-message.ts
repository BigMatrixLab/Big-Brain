/** Longest card title made from a message's first line. */
export const CARD_TITLE_MAX = 120;
/** The card description allows 10,000 characters; leave room for the link back. */
const DESCRIPTION_TEXT_MAX = 9_000;

/** The first non-empty line of a message, on one line, cut to 120 characters ("..." when cut). */
export function cardTitleFromMessage(text: string): string {
  const first = text.split(/\r?\n/).map((line) => line.replace(/\s+/g, " ").trim()).find((line) => line.length > 0) ?? "";
  if (first.length <= CARD_TITLE_MAX) return first;
  return `${first.slice(0, CARD_TITLE_MAX - 3).trimEnd()}...`;
}

/** The message text, then a line that links back to the message. */
export function cardDescriptionFromMessage(text: string, link: string): string {
  const body = text.trim().slice(0, DESCRIPTION_TEXT_MAX);
  const from = `From a chat message: ${link}`;
  return body ? `${body}\n\n${from}` : from;
}
