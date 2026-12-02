import { excerptAround, findReference } from "@big-brain/shared";
import type { CardChatMention, CardDiscussResult } from "@big-brain/types";
import type { Http } from "../http";
import { mockRead } from "../mock/transport";
import { mockChatApi, mockProjectChannelId } from "./chat";

/*
 * Cards and chat (docs/01-product/connected-plan.md, Phase 3). The mock applies the server's rules: both calls
 * are for project members, Admins and Superadmins (forbidden for an outsider), the card must belong to the
 * project, and mentions come from the project channel's search, whole references only, at most 10.
 */

export interface CardChatApi {
  /** Posts "SCR-46 Title" and a link to the card in the project's channel, as the signed-in person. */
  discussCard(projectId: string, cardId: string): Promise<CardDiscussResult>;
  /** Messages in the project's channel that name the card, newest first, at most 10. */
  cardMentions(projectId: string, cardId: string): Promise<CardChatMention[]>;
}

const MAX_MENTIONS = 10;

export function httpCardChat(http: Http): CardChatApi {
  const path = (projectId: string, cardId: string) => `/v1/projects/${encodeURIComponent(projectId)}/cards/${encodeURIComponent(cardId)}`;
  return {
    discussCard: (projectId, cardId) => http.post(`${path(projectId, cardId)}/discuss`),
    cardMentions: (projectId, cardId) => http.get(`${path(projectId, cardId)}/mentions`),
  };
}

/** What the mock projects module lends: the card the viewer may open in that project, or the error the server gives. */
export interface MockCardRef {
  projectId: string;
  ref: string;
  title: string;
}

export function mockCardChat(open: (projectId: string, cardId: string) => MockCardRef): CardChatApi {
  const chat = mockChatApi();
  const channelOf = (projectId: string) => mockProjectChannelId(projectId) ?? "";
  return {
    discussCard: async (projectId, cardId) => {
      const card = await mockRead(() => open(projectId, cardId));
      const conversationId = channelOf(card.projectId);
      const text = `${card.ref} ${card.title}\n/projects/board/?id=${encodeURIComponent(card.projectId)}&card=${encodeURIComponent(card.ref)}`;
      const record = await chat.send(conversationId, { text });
      return { conversationId, messageId: record.id };
    },
    cardMentions: async (projectId, cardId) => {
      const card = await mockRead(() => open(projectId, cardId));
      const conversationId = channelOf(card.projectId);
      const hits = await chat.search({ q: card.ref, channelId: conversationId });
      const out: CardChatMention[] = [];
      for (const { message, channel } of hits) {
        const at = findReference(message.text, card.ref);
        if (!at) continue;
        out.push({
          conversationId,
          conversationName: channel.name,
          messageId: message.id,
          author: message.author,
          excerpt: excerptAround(message.text, at.index, at.length),
          at: message.createdAt,
        });
        if (out.length === MAX_MENTIONS) break;
      }
      return out;
    },
  };
}
