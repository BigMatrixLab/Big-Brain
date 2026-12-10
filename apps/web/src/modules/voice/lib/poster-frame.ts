import { POSTER_HEIGHT, POSTER_WIDTH } from "./poster-brief";

/*
 * An uploaded poster is untrusted HTML. It is shown in an iframe with an empty `sandbox` (no scripts, no forms, no
 * same-origin access), and this adds a Content Security Policy so it cannot load anything from the network either.
 */
const POLICY = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:">`;

/** The poster with the policy put first in its head, ready for `srcdoc`. */
export function posterDocument(html: string): string {
  const head = /<head[^>]*>/i.exec(html);
  if (head) return html.slice(0, head.index + head[0].length) + POLICY + html.slice(head.index + head[0].length);
  const root = /<html[^>]*>/i.exec(html);
  if (root) return html.slice(0, root.index + root[0].length) + `<head>${POLICY}</head>` + html.slice(root.index + root[0].length);
  return `<!doctype html><html><head>${POLICY}</head><body>${html}</body></html>`;
}

/** How much to shrink the poster canvas to fit a box of this width. */
export function posterScale(boxWidth: number): number {
  return boxWidth > 0 ? boxWidth / POSTER_WIDTH : 0;
}

/** Height of the scaled poster for a box of this width (keeps 16:9). */
export function posterBoxHeight(boxWidth: number): number {
  return Math.round(boxWidth * (POSTER_HEIGHT / POSTER_WIDTH));
}
