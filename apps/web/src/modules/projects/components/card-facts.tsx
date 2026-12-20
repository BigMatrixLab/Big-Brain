"use client";

import { CalendarClock, CalendarPlus, Columns3, Flag, Tag, Users } from "lucide-react";
import type { Board, CardDetail } from "@big-brain/types";
import { formatDayKey } from "@big-brain/shared";
import { Avatar, Chip, dueStatus, Note } from "@big-brain/ui";
import { PersonLink } from "@/shared/people/person-link";
import { LazyMarkdownView } from "@/shared/markdown/markdown-view.lazy";
import { dueOnToIso } from "../lib/board";
import { priorityLabel } from "../lib/priority";
import { DueTag } from "./card-fields";
import { PriorityDot } from "./priority-dot";

/**
 * The card's details, read only, as the Fund tracker sheet shows a call: lane, priority, assignees, labels and dates
 * as an icon list, then the description. Edit card opens the form to change them.
 */
export function CardFacts({ card, board }: { card: CardDetail; board: Board }) {
  const lane = board.lanes.find((l) => l.id === card.laneId);
  const status = card.dueOn ? dueStatus(dueOnToIso(card.dueOn), { done: card.done }) : null;
  return (
    <div className="flex flex-col gap-4">
      <dl className="bb-kv bb-callfacts m-0 min-w-0">
        <dt>
          <Columns3 className="bb-ico" aria-hidden />
          Lane
        </dt>
        <dd>{lane?.name ?? "Unknown lane"}</dd>
        <dt>
          <Flag className="bb-ico" aria-hidden />
          Priority
        </dt>
        <dd>
          <span className="inline-flex items-center gap-1.5">
            <PriorityDot priority={card.priority} />
            {priorityLabel(card.priority)}
          </span>
        </dd>
        <dt>
          <Users className="bb-ico" aria-hidden />
          Assignees
        </dt>
        <dd>
          {card.assignees.length === 0 ? (
            <span className="bb-muted">Nobody yet</span>
          ) : (
            <span className="inline-flex flex-wrap items-center justify-end gap-x-3 gap-y-1.5">
              {card.assignees.map((p) => (
                <span key={p.id} className="inline-flex items-center gap-1.5">
                  <Avatar name={p.name} color={p.role.color} src={p.avatarUrl} size="sm" />
                  <PersonLink person={p} colored />
                </span>
              ))}
            </span>
          )}
        </dd>
        <dt>
          <Tag className="bb-ico" aria-hidden />
          Labels
        </dt>
        <dd>
          {card.labels.length === 0 ? (
            <span className="bb-muted">No labels</span>
          ) : (
            <span className="inline-flex flex-wrap justify-end gap-1.5">
              {card.labels.map((l) => (
                <Chip key={l.id} label={l.name} swatch={l.color} />
              ))}
            </span>
          )}
        </dd>
        <dt>
          <CalendarPlus className="bb-ico" aria-hidden />
          Start date
        </dt>
        <dd>{card.startOn ? formatDayKey(card.startOn) : <span className="bb-muted">None</span>}</dd>
        <dt>
          <CalendarClock className="bb-ico" aria-hidden />
          Due date
        </dt>
        <dd>
          {card.dueOn ? (
            <span className="inline-flex flex-wrap items-center justify-end gap-2">
              {formatDayKey(card.dueOn)}
              {status ? <DueTag state={status.state} text={status.text} /> : null}
            </span>
          ) : (
            <span className="bb-muted">None</span>
          )}
        </dd>
      </dl>
      <section aria-labelledby="card-description" className="flex flex-col gap-2">
        <h3 id="card-description" className="bb-label m-0">
          Description
        </h3>
        {card.description.trim() ? <LazyMarkdownView source={card.description} /> : <Note size="small">No description.</Note>}
      </section>
    </div>
  );
}
