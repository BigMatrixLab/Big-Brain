"use client";

import { useState } from "react";
import { Archive, CircleAlert, Copy, Ellipsis, Eye, History, Link as LinkIcon, RotateCcw, Undo2 } from "lucide-react";
import type { Board, CardDetail, CardUpdateInput } from "@big-brain/types";
import { formatDateTime } from "@big-brain/shared";
import { Alert, Button, EmptyState, IconButton, LoadingRegion, Menu, Skeleton, SkeletonText, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { PersonLink } from "@/shared/people/person-link";
import { useResource } from "@/shared/data/use-resource";
import { LeaveWarning } from "@/shared/leave/leave-warning";
import { useLeaveWarnings } from "@/shared/leave/use-leave-warnings";
import { routes } from "@/shared/nav/routes";
import { Sheet } from "@/shell/sheet";
import { ActivityFeed } from "./activity-feed";
import { AssigneesField, CardTitle, DatesFields, DescriptionField, LabelsField, LaneField, PriorityField } from "./card-fields";
import { CardChatMentions, CardSourceLine, DiscussButton } from "./card-chat-panel";
import { CardAttachments, CardChecklist, CardComments } from "./card-sections";
import { useCopyCardPrompt } from "./copy-card-prompt";

export interface CardSheetProps {
  /** Card id or reference ("SCR-42"), from `?card=`. */
  cardKey: string;
  board: Board;
  onClose: () => void;
  /** Keeps the board's copy of the card in step with edits made here. */
  onCardChange: (card: CardDetail) => void;
  /** Moves the card to the end of a lane (the board updates at once and rolls back on error). */
  onMove: (cardId: string, laneId: string) => Promise<boolean>;
  onArchive: (card: CardDetail) => void;
  onRestore: (card: CardDetail) => Promise<void>;
}

/** HANDOFF page 11: card detail in a side sheet over the board. Full screen on phones. */
export function CardSheet({ cardKey, board, onClose, onCardChange, onMove, onArchive, onRestore }: CardSheetProps) {
  const res = useResource(() => api.projects.card(cardKey), [cardKey]);
  const { toast } = useToast();
  const card = res.status === "ready" ? res.data : null;
  const { copyPrompt, dialog: copyDialog } = useCopyCardPrompt(board);

  const setCard = (next: CardDetail) => {
    res.setData(next);
    onCardChange(next);
  };

  const save = async (input: CardUpdateInput) => {
    if (!card) throw new Error("The card is still loading.");
    try {
      const next = await api.projects.updateCard(card.id, input);
      setCard(next);
      return next;
    } catch (err) {
      toast({ tone: "danger", title: "Change not saved", description: err instanceof Error ? err.message : undefined });
      throw err;
    }
  };

  const watch = async () => {
    if (!card) return;
    try {
      const next = await api.projects.watchCard(card.id, !card.watching);
      setCard(next);
      toast({
        title: next.watching ? "Watching this card" : "Stopped watching",
        description: next.watching ? "You hear about comments, moves and due dates." : undefined,
      });
    } catch (err) {
      toast({ tone: "danger", title: "Not changed", description: err instanceof Error ? err.message : undefined });
    }
  };

  const copyLink = async () => {
    if (!card) return;
    const url = `${window.location.origin}${routes.board(board.project.id, card.ref)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Link copied", description: `${card.ref} ${card.title}` });
    } catch {
      toast({ tone: "attention", title: "Could not copy the link", description: url });
    }
  };

  const move = async (laneId: string) => {
    if (!card) return;
    const lane = board.lanes.find((l) => l.id === laneId);
    const before = card;
    res.setData({ ...card, laneId, done: lane?.done ?? false });
    if (!(await onMove(card.id, laneId))) res.setData(before);
  };

  const editable = Boolean(card?.permissions.canEdit && !card.archivedAt);
  // Warn when an assignee is on leave on the due day. Asking about every member also tells the picker who is deactivated.
  const leave = useLeaveWarnings({
    people: card?.assignees ?? [],
    day: card?.dueOn ?? null,
    alsoCheck: board.project.members.map((m) => m.person.id),
    enabled: editable,
  });

  return (
    <>
    <Sheet
      open
      onClose={onClose}
      title={card ? `Card ${card.ref}` : "Card"}
      className="md:max-w-[640px]"
      headerActions={
        card ? (
          <>
            <IconButton
              label={card.watching ? "Stop watching this card" : "Watch this card"}
              tooltip={card.watching ? "Watching" : "Watch"}
              icon={Eye}
              pressed={card.watching}
              size="sm"
              onClick={() => void watch()}
            />
            <Menu
              label="Card actions"
              align="end"
              items={[
                { id: "copy", label: "Copy link", icon: LinkIcon, onSelect: () => void copyLink() },
                { id: "copy-prompt", label: "Copy as prompt", icon: Copy, onSelect: () => void copyPrompt(card) },
                ...(editable
                  ? [
                      { id: "sep", kind: "separator" as const },
                      { id: "archive", label: "Archive card", icon: Archive, onSelect: () => onArchive(card) },
                    ]
                  : []),
              ]}
              trigger={<IconButton label="Card actions" tooltip="More" icon={Ellipsis} size="sm" />}
            />
          </>
        ) : null
      }
    >
      {res.status === "loading" ? (
        <CardSkeleton />
      ) : res.status === "error" ? (
        <div className="p-4">
          <EmptyState
            alert
            icon={CircleAlert}
            title={res.error.code === "not_found" ? "We could not find that card" : res.error.code === "forbidden" ? "You cannot open this card" : "Could not load the card"}
            headingLevel={3}
            className="bb-empty--danger"
            action={
              res.error.code === "not_found" || res.error.code === "forbidden" ? (
                <Button onClick={onClose}>Back to the board</Button>
              ) : (
                <Button icon={RotateCcw} onClick={res.reload}>
                  Retry
                </Button>
              )
            }
          >
            {res.error.message}
          </EmptyState>
        </div>
      ) : (
        <div className="flex flex-col gap-6 p-4 sm:p-5">
          {res.data.archivedAt ? (
            <Alert
              tone="attention"
              icon={Archive}
              title="This card is archived"
              actions={
                res.data.permissions.canEdit ? (
                  <Button size="sm" icon={Undo2} onClick={() => void onRestore(res.data).then(res.reload)}>
                    Restore card
                  </Button>
                ) : undefined
              }
            >
              It is hidden from the board. Nothing was deleted.
            </Alert>
          ) : !res.data.permissions.canEdit ? (
            <Alert tone="info" title="Read only">
              This project is archived, so its cards cannot change.
            </Alert>
          ) : null}

          <div className="flex flex-col gap-1">
            <CardTitle card={res.data} onSave={save} />
            <p className="type-meta m-0 text-text-muted">
              Added by <PersonLink person={res.data.createdBy} /> on{" "}
              <time dateTime={res.data.createdAt} title={formatDateTime(res.data.createdAt)}>
                {formatDateTime(res.data.createdAt)}
              </time>
            </p>
            <CardSourceLine card={res.data} />
            <span className="mt-1 flex flex-wrap justify-end gap-2 self-end">
              <Button size="sm" icon={Copy} onClick={() => void copyPrompt(res.data)}>
                Copy as prompt
              </Button>
              {res.data.permissions.canEdit && !res.data.archivedAt ? <DiscussButton card={res.data} projectId={board.project.id} /> : null}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <LaneField card={res.data} board={board} onMove={(laneId) => void move(laneId)} />
            <PriorityField card={res.data} onSave={save} />
            <LabelsField card={res.data} board={board} onSave={save} />
            <div className="sm:col-span-2">
              <AssigneesField card={res.data} board={board} onSave={save} hiddenIds={leave.inactiveIds} />
            </div>
            <DatesFields card={res.data} onSave={save} />
          </div>
          <LeaveWarning lines={leave.lines} />

          <DescriptionField key={res.data.id} card={res.data} onSave={save} />
          <CardChecklist card={res.data} setCard={setCard} />
          <CardAttachments card={res.data} setCard={setCard} />
          <CardComments card={res.data} setCard={setCard} people={board.project.members.map((m) => m.person)} />
          <CardChatMentions card={res.data} projectId={board.project.id} />
          <CardHistory card={res.data} projectId={board.project.id} />
        </div>
      )}
    </Sheet>
    {copyDialog}
    </>
  );
}

function CardHistory({ card, projectId }: { card: CardDetail; projectId: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? card.history : card.history.slice(0, 6);
  return (
    <section aria-labelledby="card-history" className="flex flex-col gap-2">
      <h3 id="card-history" className="bb-label m-0 flex items-center gap-1.5">
        <History className="bb-ico" aria-hidden />
        History
      </h3>
      <ActivityFeed events={shown} projectId={projectId} variant="card" />
      {card.history.length > shown.length ? (
        <span>
          <Button size="sm" variant="ghost" onClick={() => setAll(true)}>
            Show all {card.history.length} changes
          </Button>
        </span>
      ) : null}
    </section>
  );
}

function CardSkeleton() {
  return (
    <LoadingRegion label="Loading the card" className="flex flex-col gap-6 p-4 sm:p-5">
      <Skeleton width="75%" height={24} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton width={70} height={10} />
            <Skeleton shape="block" height={36} />
          </div>
        ))}
      </div>
      <SkeletonText lines={["30%", "95%", "80%", "60%"]} />
      <SkeletonText lines={["25%", "70%", "65%"]} />
    </LoadingRegion>
  );
}
