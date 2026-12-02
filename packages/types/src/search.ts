// Types for global search (docs/01-product/connected-plan.md, Phase 4). GET /v1/search?q=.

/** What a result is. The API lists kinds in this order. */
export type SearchKind = "person" | "project" | "card" | "meeting" | "channel" | "document" | "fund" | "funding_call";

/** One hit: what to show, and the web route of the item's home page. */
export interface SearchResult {
  kind: SearchKind;
  id: string;
  title: string;
  subtitle?: string;
  href: string;
}
