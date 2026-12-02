import type { MeetingItemCardResult } from "@big-brain/types";
import { ApiError } from "../errors";
import type { Http } from "../http";
import { invalid, mockWrite, notFound } from "../mock/transport";
import { mockCardRef, mockMakeCardFor } from "./projects";

/*
 * Action items to cards (docs/01-product/connected-plan.md, Phase 3). The mock applies the server's rules: the
 * meeting needs a project, the viewer must be able to add cards to it (members, Admins, Superadmins), an item
 * that already has a card gives a conflict naming it, deleted items are not found, and "make cards from all"
 * takes the first 8 such items, in list order (press again for the rest).
 */

export interface MeetingCardsApi {
  /** Turns one action item into a card on the meeting's project board (the first lane unless `listId` is given). */
  makeCardFromActionItem(meetingId: string, itemId: string, input?: { listId?: string }): Promise<MeetingItemCardResult>;
  /** Turns the first 8 action items that have no card yet into cards. Returns the cards made, in list order. */
  makeCardsFromActionItems(meetingId: string): Promise<MeetingItemCardResult[]>;
}

export const MAX_BULK_CARDS = 8;
const TITLE_MAX = 200;
const NO_PROJECT = "This meeting has no project, so there is no board to add a card to.";

export function httpMeetingCards(http: Http): MeetingCardsApi {
  const base = (id: string) => `/v1/meetings/${encodeURIComponent(id)}/action-items`;
  return {
    makeCardFromActionItem: (meetingId, itemId, input = {}) => http.post(`${base(meetingId)}/${encodeURIComponent(itemId)}/card`, input),
    makeCardsFromActionItems: (meetingId) => http.post(`${base(meetingId)}/cards`),
  };
}

/** What the meetings mock lends: a meeting the viewer may see, with its (mutable) action items. */
export interface MockMeetingForCards {
  id: string;
  title: string;
  projectId: string | null;
  items: { id: string; text: string; assigneeId: string | null; dueDate: string | null; deletedAt: string | null; cardId: string | null }[];
}

type MockItem = MockMeetingForCards["items"][number];

export function mockMeetingCards(open: (meetingId: string) => MockMeetingForCards): MeetingCardsApi {
  const convert = (m: MockMeetingForCards & { projectId: string }, item: MockItem, listId?: string): MeetingItemCardResult => {
    const cut = item.text.length > TITLE_MAX;
    const description = [cut ? item.text : "", `From the meeting ${m.title}`, `/meetings/view/?id=${encodeURIComponent(m.id)}`].filter(Boolean).join("\n\n");
    const card = mockMakeCardFor(m.projectId, {
      ...(listId ? { listId } : {}),
      title: cut ? `${item.text.slice(0, TITLE_MAX - 3).trimEnd()}...` : item.text,
      description,
      dueOn: item.dueDate,
      assigneeId: item.assigneeId,
    });
    item.cardId = card.id;
    return { itemId: item.id, cardId: card.id, reference: card.ref, projectId: card.projectId };
  };
  const withProject = (id: string) => {
    const m = open(id);
    if (!m.projectId) invalid(NO_PROJECT);
    return m as MockMeetingForCards & { projectId: string };
  };
  return {
    makeCardFromActionItem: (meetingId, itemId, input = {}) =>
      mockWrite(() => {
        const m = withProject(meetingId);
        const item = m.items.find((i) => i.id === itemId);
        if (!item || item.deletedAt) notFound("That action item");
        if (item.cardId) {
          const card = mockCardRef(item.cardId);
          throw new ApiError(
            "conflict",
            card ? `This action item is already card ${card.ref}.` : "This action item already has a card.",
            409,
            card ? { cardId: card.id, reference: card.ref, projectId: card.projectId } : {},
          );
        }
        return convert(m, item, input.listId);
      }),
    makeCardsFromActionItems: (meetingId) =>
      mockWrite(() => {
        const m = withProject(meetingId);
        const pending = m.items.filter((i) => !i.deletedAt && !i.cardId).slice(0, MAX_BULK_CARDS);
        return pending.map((item) => convert(m, item));
      }),
  };
}
