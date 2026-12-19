/*
 * Turns a meeting chat message into text and web links. Only http and https addresses become links; the message
 * itself is never changed (the room stores plain text). Punctuation that ends a sentence is left outside the link:
 * "see https://a.com/x." links https://a.com/x, and a closing bracket stays outside unless the address opened one.
 */

export interface TextPart {
  text: string;
  /** Set for a web address; absent for plain text. */
  href?: string;
}

const URL_AT = /https?:\/\/[^\s<>]+/gi;
const TRAILING = /[.,;:!?'"]+$/;

function count(text: string, char: string): number {
  return text.split(char).length - 1;
}

/** The address without the punctuation that belongs to the sentence around it. */
function trimAddress(raw: string): string {
  let url = raw;
  for (;;) {
    const before = url;
    url = url.replace(TRAILING, "");
    if (url.endsWith(")") && count(url, ")") > count(url, "(")) url = url.slice(0, -1);
    if (url.endsWith("]") && count(url, "]") > count(url, "[")) url = url.slice(0, -1);
    if (url === before) return url;
  }
}

export function linkify(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_AT)) {
    const at = match.index ?? 0;
    const url = trimAddress(match[0]);
    // "http://" alone, or nothing after the scheme, is not an address.
    if (!/^https?:\/\/[^/\s?#]+/i.test(url)) continue;
    if (at > last) parts.push({ text: text.slice(last, at) });
    parts.push({ text: url, href: url });
    last = at + url.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts.length > 0 ? parts : [{ text }];
}
