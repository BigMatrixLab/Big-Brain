"use client";

import { useEffect, useState } from "react";
import { Archive, CircleAlert, Copy, Ellipsis, Eye, History, Link as LinkIcon, Pencil, RotateCcw, Undo2 } from "lucide-react";
import type { Board, CardDetail } from "@big-brain/types";
import { formatDateTime } from "@big-brain/shared";
import { Alert, Button, EmptyState, IconButton, LoadingRegion, Menu, Skeleton, SkeletonText, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useShell } from "@/shell/shell-context";
import { PersonLink } from "@/shared/people/person-link";
import { useResource } from "@/shared/data/use-resource";
import { LeaveWarning } from "@/shared/leave/leave-warning";
import { useLeaveWarnings } from "@/shared/leave/use-leave-warnings";
import { routes } from "@/shared/nav/routes";
import { Sheet, SheetActions } from "@/shell/sheet";
import { ActivityFeed } from "./activity-feed";
import { CardFacts } from "./card-facts";
import { CardRelief } from "./card-relief";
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
  /** Opens the card form to change the details. */
  onEdit: (card: CardDetail) => void;
  /** The card as the form just saved it; the sheet shows it without loading again. */
  latest?: CardDetail | null;
  onArchive: (card: CardDetail) => void;
  onRestore: (card: CardDetail) => Promise<void>;
}

/** HANDOFF page 11: card detail in a side sheet over the board. Full screen on phones. */
export function CardSheet({ cardKey, board, onClose, onCardChange, onEdit, latest, onArchive, onRestore }: CardSheetProps) {
  const res = useResource(() => api.projects.card(cardKey), [cardKey]);
  const { toast } = useToast();
  const card = res.status === "ready" ? res.data : null;
  const { copyPrompt, dialog: copyDialog } = useCopyCardPrompt(board);

  // Its notifications have been seen now: the bell and the number on the project follow.
  const { refreshUnread } = useShell();
  const seen = card ? routes.board(card.projectId, card.ref) : null;
  useEffect(() => {
    if (seen) api.notifications.markLinkRead(seen).then(refreshUnread, () => undefined);
  }, [seen, refreshUnread]);

  const setCard = (next: CardDetail) => {
    res.setData(next);
    onCardChange(next);
  };

  // A save from the card form: show it at once.
  useEffect(() => {
    if (latest && res.status === "ready" && latest.id === res.data.id && latest !== res.data) res.setData(latest);
    // Only a newer saved card should replace what is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest]);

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

  const editable = Boolean(card?.permissions.canEdit && !card.archivedAt);
  // Warn when an assignee is on leave on the due day.
  const leave = useLeaveWarnings({ people: card?.assignees ?? [], day: card?.dueOn ?? null, enabled: editable });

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
            <h3 className="bb-section m-0 text-[20px] leading-7">{res.data.title}</h3>
            <p className="type-meta m-0 text-text-muted">
              Added by <PersonLink person={res.data.createdBy} /> on{" "}
              <time dateTime={res.data.createdAt} title={formatDateTime(res.data.createdAt)}>
                {formatDateTime(res.data.createdAt)}
              </time>
            </p>
            <CardSourceLine card={res.data} />
          </div>
          {/* Pinned to the bottom of the sheet in both themes, as in the Fund tracker. Copy as prompt is in the ... menu. */}
          {editable ? (
            <SheetActions>
              <div className="flex flex-wrap gap-2 border-t border-separator pt-4">
                <Button variant="secondary" icon={Pencil} onClick={() => onEdit(res.data)}>
                  Edit card
                </Button>
                <DiscussButton card={res.data} projectId={board.project.id} size="md" />
              </div>
            </SheetActions>
          ) : null}

          <CardRelief card={res.data} board={board} setCard={setCard} />
          <CardFacts card={res.data} board={board} />
          <LeaveWarning lines={leave.lines} />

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
