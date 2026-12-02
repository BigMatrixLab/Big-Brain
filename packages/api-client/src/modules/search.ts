import { dhakaDayKey, formatDayKey, homeRoutes, SEARCH_MAX_CHARS, SEARCH_MAX_PER_KIND, SEARCH_MIN_CHARS } from "@big-brain/shared";
import type { SearchResult } from "@big-brain/types";
import type { Http } from "../http";
import { qs } from "../http";
import { hasLevel, invalid, mockRead, viewer } from "../mock/transport";
import { mockChatApi } from "./chat";
import { mockDocumentsApi } from "./documents";
import { mockFinanceApi } from "./finance";
import { mockFundTrackerApi } from "./fund-tracker";
import { mockMeetingsApi } from "./meetings";
import { mockCanOpenProfile } from "./people-hub";
import { mockPeopleApi } from "./people";
import { mockCardsSnapshot, mockProjectsApi } from "./projects";

/*
 * Global search (docs/01-product/connected-plan.md, Phase 4). The server fans out to each module and applies that
 * module's visibility rule; the mock does the same by asking the other mocks, so it shows what the viewer can see:
 * their projects (all for Admins), those projects' cards, their meetings, channels they can read (no DMs),
 * documents (all for Admins, their own otherwise), funds and funding calls for Superadmins, and people whose
 * profile they may open. At most 8 per kind, in the fixed order person, project, card, meeting, channel,
 * document, fund, funding call.
 */

export interface SearchApi {
  /** `q` is trimmed and must be 2 to 80 characters, else invalid_input. */
  search(q: string): Promise<SearchResult[]>;
}

export function httpSearchApi(http: Http): SearchApi {
  return { search: (q) => http.get(`/v1/search${qs({ q })}`) };
}

const WIDE_MS = 2 * 365 * 86_400_000;
const has = (q: string, ...fields: (string | null | undefined)[]) => fields.some((f) => (f ?? "").toLowerCase().includes(q));

export function mockSearchApi(): SearchApi {
  const people = mockPeopleApi();
  const projects = mockProjectsApi();
  const meetings = mockMeetingsApi();
  const chat = mockChatApi();
  const documents = mockDocumentsApi();
  const finance = mockFinanceApi();
  const fundTracker = mockFundTrackerApi();
  const cap = <T,>(list: T[]) => list.slice(0, SEARCH_MAX_PER_KIND);

  return {
    search: async (raw) => {
      const q = raw.trim();
      if (q.length < SEARCH_MIN_CHARS) invalid("Type at least 2 characters to search.");
      if (q.length > SEARCH_MAX_CHARS) invalid("Keep the search to 80 characters or fewer.");
      await mockRead(() => 0);
      const me = viewer();
      const needle = q.toLowerCase();
      const superadmin = hasLevel("superadmin", me);
      const now = Date.now();
      const [everyone, mine, meetingList, channelGroups, docs, funds, calls] = await Promise.all([
        people.list(),
        projects.list(),
        meetings.list({ from: new Date(now - WIDE_MS).toISOString(), to: new Date(now + WIDE_MS).toISOString() }),
        chat.channels(),
        hasLevel("admin", me) ? documents.hub() : documents.mine().then((m) => m.documents),
        superadmin ? finance.funds() : Promise.resolve([]),
        superadmin ? fundTracker.list() : Promise.resolve([]),
      ]);
      const open = mine.filter((p) => p.status === "active");
      const openIds = new Set(open.map((p) => p.id));
      const projectName = new Map(open.map((p) => [p.id, p.name]));
      const seen = new Set<string>();
      const meetingHits = meetingList.filter((m) => {
        const series = m.id.split("__")[0] ?? m.id;
        if (seen.has(series) || !has(needle, m.title)) return false;
        seen.add(series);
        return true;
      });
      const cards = mockCardsSnapshot()
        .filter((c) => openIds.has(c.projectId) && has(needle, c.ref, c.title))
        .sort((a, b) => Number(b.ref.toLowerCase() === needle) - Number(a.ref.toLowerCase() === needle));
      const admin = hasLevel("admin", me);
      return [
        ...cap(everyone.filter((p) => p.status === "active" && mockCanOpenProfile(me, p.id) && has(needle, p.name, p.email))).map(
          (p): SearchResult => ({ kind: "person", id: p.id, title: p.name, subtitle: p.role.name, href: homeRoutes.person(p.id) }),
        ),
        ...cap(open.filter((p) => has(needle, p.name, p.key))).map((p): SearchResult => ({ kind: "project", id: p.id, title: p.name, subtitle: p.key, href: homeRoutes.project(p.id) })),
        ...cap(cards).map((c): SearchResult => ({ kind: "card", id: c.id, title: `${c.ref} ${c.title}`, subtitle: projectName.get(c.projectId), href: homeRoutes.board(c.projectId, c.ref) })),
        ...cap(meetingHits).map((m): SearchResult => ({ kind: "meeting", id: m.id, title: m.title, subtitle: formatDayKey(dhakaDayKey(m.start)), href: homeRoutes.meeting(m.id) })),
        ...cap([...channelGroups.projects, ...channelGroups.company, ...channelGroups.private].filter((c) => has(needle, c.name))).map(
          (c): SearchResult => ({ kind: "channel", id: c.id, title: `#${c.name}`, href: homeRoutes.chat(c.id) }),
        ),
        ...cap(docs.filter((d) => has(needle, d.title, d.referenceNumber))).map(
          (d): SearchResult => ({ kind: "document", id: d.id, title: d.title, subtitle: d.referenceNumber ?? "Draft", href: homeRoutes.document(d.id, admin) }),
        ),
        ...cap(funds.filter((f) => has(needle, f.name, f.code, f.awardId))).map((f): SearchResult => ({ kind: "fund", id: f.id, title: f.name, subtitle: f.code ?? f.source, href: homeRoutes.fund(f.id) })),
        ...cap(calls.filter((c) => has(needle, c.title, c.funder))).map((c): SearchResult => ({ kind: "funding_call", id: c.id, title: c.title, subtitle: c.funder, href: homeRoutes.fundCall(c.id) })),
      ];
    },
  };
}
