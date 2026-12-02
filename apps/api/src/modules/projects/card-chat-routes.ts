import type { CardChatMention, CardDiscussResult } from "@big-brain/types";
import { Hono } from "hono";
import { notFound } from "../../common/errors";
import type { AppEnv } from "../../env";
import { mentionsOfReference, postToProjectChannel } from "../chat/service";
import { cardLink, cardOr404 } from "./card-routes";
import { ctx } from "./context";
import { projectAccess } from "./service";

// Cards and chat (docs/01-product/connected-plan.md, Phase 3): Discuss posts a card quote to the project
// channel; mentions lists the channel's messages that name the card. Both are for project members, Admins and Superadmins.
export const routes = new Hono<AppEnv>();

/** The card, which must belong to the project in the path; the viewer must be able to open the project. */
async function projectCard(c: Parameters<typeof ctx>[0]) {
  const { db, viewer } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id") ?? "");
  const card = await cardOr404(db, c.req.param("cardId") ?? "");
  if (card.projectId !== access.projectId) notFound("That card");
  return { viewer, card };
}

routes.post("/v1/projects/:id/cards/:cardId/discuss", async (c) => {
  const { viewer, card } = await projectCard(c);
  const text = `${card.reference} ${card.title}\n${cardLink(card.projectId, card.reference)}`;
  return c.json((await postToProjectChannel(c, viewer, card.projectId, text)) satisfies CardDiscussResult);
});

routes.get("/v1/projects/:id/cards/:cardId/mentions", async (c) => {
  const { viewer, card } = await projectCard(c);
  return c.json((await mentionsOfReference(c, viewer, card.projectId, card.reference)) satisfies CardChatMention[]);
});
