/** Global search (docs/01-product/connected-plan.md, Phase 4): limits and the home page of each result kind. */

export const SEARCH_MIN_CHARS = 2;
export const SEARCH_MAX_CHARS = 80;
/** Most results of one kind. */
export const SEARCH_MAX_PER_KIND = 8;

/** Result kinds in the order the API and the command menu list them. */
export const SEARCH_KIND_ORDER = ["person", "project", "card", "meeting", "channel", "document", "fund", "funding_call"] as const;

const enc = encodeURIComponent;

/** Web routes of the pages a search result opens. The web app's route table reuses these, so the strings live once. */
export const homeRoutes = {
  person: (id: string) => `/people/view/?id=${enc(id)}`,
  project: (id: string) => `/projects/view/?id=${enc(id)}`,
  board: (id: string, card?: string) => `/projects/board/?id=${enc(id)}${card ? `&card=${enc(card)}` : ""}`,
  chat: (channel?: string) => (channel ? `/chat/?c=${enc(channel)}` : "/chat/"),
  meeting: (id: string) => `/meetings/view/?id=${enc(id)}`,
  fund: (id: string) => `/finance/fund/?id=${enc(id)}`,
  fundCall: (id: string) => `/fund-tracker/?card=${enc(id)}`,
  documents: "/documents/",
  documentHub: "/documents/hub/",
  /** Admins open a document in the Document Hub; everyone else lands on My documents. */
  document: (id: string, inHub: boolean) => (inHub ? `/documents/hub/?id=${enc(id)}` : "/documents/"),
} as const;
