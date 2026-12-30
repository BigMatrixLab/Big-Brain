import { noReturnAt, pastNoReturn, RELIEF_REASON_MIN } from "@big-brain/shared";
import type { CardDetail } from "@big-brain/types";
import { ApiError } from "../errors";
import { conflict, invalid, notFound, nowIso, viewer } from "../mock/transport";
import { editableCard } from "./projects-mock-cards";
import { findPerson, nextId } from "./projects-mock-data";
import { boundToCard, cardDetail, cardSummary, permissionsFor } from "./projects-mock-views";
import { record } from "./projects-mock-writes";

/** Relief from a card, as the API does it (apps/api/src/modules/projects/relief-routes.ts). */

export function askRelief(cardId: string, reason: string): CardDetail {
  const { card, project } = editableCard(cardId);
  const me = viewer().id;
  if (reason.trim().length < RELIEF_REASON_MIN) invalid("Explain why in a few words, so the person who assigned you can decide.", { field: "reason" });
  if (!card.assigneeIds.includes(me)) conflict("You are not assigned to this card.");
  if (!boundToCard(card, project)) conflict("You can take yourself off this card. Press Edit card and change the assignees.");
  if (card.archivedAt || cardSummary(card).done) conflict("This card is finished, so there is nothing to be relieved from.");
  if (card.relief?.some((r) => r.personId === me)) conflict("You already asked. Wait for the answer, or withdraw the request.");
  if (pastNoReturn(noReturnAt(card.dueOn), Date.now())) conflict("PoNR reached: the card is due in less than 24 hours, so you can no longer be relieved.");
  card.relief = [...(card.relief ?? []), { id: nextId("rlf"), personId: me, reason: reason.trim(), askedAt: nowIso() }];
  record(project, "card_assigned", "asked to be relieved from this card", card);
  return cardDetail(card);
}

export function withdrawRelief(cardId: string): CardDetail {
  const { card, project } = editableCard(cardId);
  const me = viewer().id;
  if (!card.relief?.some((r) => r.personId === me)) notFound("That request");
  card.relief = card.relief?.filter((r) => r.personId !== me);
  record(project, "card_assigned", "withdrew the request for relief", card);
  return cardDetail(card);
}

export function answerRelief(cardId: string, requestId: string, { relieve, assignTo = null }: { relieve: boolean; assignTo?: string | null }): CardDetail {
  const { card, project } = editableCard(cardId);
  const me = viewer().id;
  const request = card.relief?.find((r) => r.id === requestId);
  if (!request) conflict("This request was already answered or withdrawn. Reload the card.");
  if (request.personId === me || (card.assignedBy?.[request.personId] !== me && !permissionsFor(project).canManage)) {
    throw new ApiError("forbidden", "Only the person who assigned them, or a Lead, the Overseer or an Admin, can answer.", 403);
  }
  const name = findPerson(request.personId).name;
  if (relieve) {
    if (assignTo && (assignTo === request.personId || !project.members.some((m) => m.personId === assignTo))) invalid("Choose an active member of this project.", { field: "assignTo" });
    card.assigneeIds = card.assigneeIds.filter((id) => id !== request.personId && id !== assignTo);
    if (assignTo) {
      card.assigneeIds.push(assignTo);
      card.assignedBy = { ...card.assignedBy, [assignTo]: me };
      if (!card.watcherIds.includes(assignTo)) card.watcherIds.push(assignTo);
    }
  }
  card.relief = card.relief?.filter((r) => r.id !== requestId);
  const summary = !relieve ? `declined ${name}'s request for relief` : assignTo ? `relieved ${name} and assigned ${findPerson(assignTo).name}` : `relieved ${name} from this card`;
  record(project, "card_assigned", summary, card);
  return cardDetail(card);
}
