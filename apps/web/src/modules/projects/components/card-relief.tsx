"use client";

import { useState } from "react";
import { HandHelping, Lock, Undo2, UserPlus } from "lucide-react";
import type { Board, CardDetail, ReliefRequest } from "@big-brain/types";
import { formatDateTime, pastNoReturn, RELIEF_REASON_MAX, RELIEF_REASON_MIN } from "@big-brain/shared";
import { Alert, Button, Modal, Note, Select, StatusTag, TextArea, Tooltip, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { LeaveWarning } from "@/shared/leave/leave-warning";
import { useLeaveWarnings } from "@/shared/leave/use-leave-warnings";
import { useViewer } from "@/shared/session/viewer";

type SetCard = (card: CardDetail) => void;

/**
 * Relief from a card. Someone assigned by another person asks for it, with a reason, until 24 hours before the card is
 * due; after that the Point of No Return (PoNR) is reached. Whoever can answer sees the request at the top.
 */
export function CardRelief({ card, board, setCard }: { card: CardDetail; board: Board; setCard: SetCard }) {
  const { viewer } = useViewer();
  const { applies, requests, noReturnAt } = card.relief;
  const mine = requests.find((r) => r.person.id === viewer.id);
  const toAnswer = requests.filter((r) => r.canAnswer);
  if (!mine && !applies && toAnswer.length === 0) return null;
  return (
    <>
      {toAnswer.map((r) => (
        <AnswerRequest key={r.id} request={r} card={card} board={board} setCard={setCard} />
      ))}
      {mine ? <OwnRequest request={mine} card={card} setCard={setCard} /> : applies ? <AskForRelief card={card} noReturnAt={noReturnAt} setCard={setCard} /> : null}
    </>
  );
}

function AskForRelief({ card, noReturnAt, setCard }: { card: CardDetail; noReturnAt: string | null; setCard: SetCard }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [ask, state] = useAction((text: string) => api.projects.askRelief(card.id, text));
  const problem = (text: string) => (text.trim().length < RELIEF_REASON_MIN ? "Explain why in a few words, so the person who assigned you can decide." : undefined);

  const send = async () => {
    const wrong = problem(reason);
    setError(wrong);
    if (wrong || reason.length > RELIEF_REASON_MAX) return;
    const next = await ask(reason.trim());
    if (!next) return;
    setOpen(false);
    setReason("");
    setCard(next);
    toast({ title: "Request sent", description: "You stay on the card until it is answered." });
  };

  return (
    <section aria-labelledby="card-relief" className="flex flex-col gap-2">
      <h3 id="card-relief" className="bb-label m-0 flex items-center gap-1.5">
        <HandHelping className="bb-ico" aria-hidden />
        Relief
      </h3>
      {noReturnAt && pastNoReturn(noReturnAt, Date.now()) ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Tooltip content="Point of No Return" delay={100}>
            <span tabIndex={0} className="inline-flex cursor-help">
              <StatusTag tone="red" icon={Lock}>
                PoNR reached
              </StatusTag>
            </span>
          </Tooltip>
          <Note size="small">The Point of No Return was {formatDateTime(noReturnAt)}, 24 hours before the card is due. You can no longer be relieved.</Note>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button size="sm" variant="secondary" icon={HandHelping} onClick={() => setOpen(true)}>
            Ask for relief
          </Button>
          <Note size="small">{noReturnAt ? `You can ask until ${formatDateTime(noReturnAt)}, 24 hours before the card is due.` : "Cannot do this one? Say why, and it can go to someone else."}</Note>
        </div>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        icon={HandHelping}
        title={`Ask for relief from ${card.ref}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="solid" busy={state.busy} busyLabel="Sending..." onClick={() => void send()}>
              Send request
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Note size="body">The person who assigned you decides, and can give the card to someone else. Only they and the people who run the project see your reason.</Note>
          <TextArea
            label="Reason"
            value={reason}
            onValueChange={(text) => {
              setReason(text);
              if (error) setError(problem(text));
            }}
            limit={RELIEF_REASON_MAX}
            rows={4}
            error={error}
            placeholder="Why can you not finish this card?"
            data-autofocus
          />
          {state.error ? <Alert tone="danger" urgent title="Not sent">{state.error.message}</Alert> : null}
        </div>
      </Modal>
    </section>
  );
}

function OwnRequest({ request, card, setCard }: { request: ReliefRequest; card: CardDetail; setCard: SetCard }) {
  const { toast } = useToast();
  const [withdraw, state] = useAction(() => api.projects.withdrawRelief(card.id));
  return (
    <Alert
      tone="info"
      icon={HandHelping}
      title="You asked to be relieved"
      actions={
        <Button
          size="sm"
          icon={Undo2}
          busy={state.busy}
          busyLabel="Withdrawing..."
          onClick={() =>
            void withdraw().then((next) => {
              if (!next) return;
              setCard(next);
              toast({ title: "Request withdrawn", description: "You stay on the card." });
            })
          }
        >
          Withdraw request
        </Button>
      }
    >
      <p className="m-0 whitespace-pre-wrap break-words">{request.reason}</p>
      <p className="type-meta m-0 mt-1 text-text-muted">Sent {formatDateTime(request.askedAt)}. You stay on the card until it is answered.</p>
      {state.error ? <p role="alert" className="m-0 mt-1">{state.error.message}</p> : null}
    </Alert>
  );
}

function AnswerRequest({ request, card, board, setCard }: { request: ReliefRequest; card: CardDetail; board: Board; setCard: SetCard }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("");
  const [answer, state] = useAction((input: { relieve: boolean; assignTo?: string | null }) => api.projects.answerRelief(card.id, request.id, input));
  const others = board.project.members.map((m) => m.person).filter((p) => p.id !== request.person.id);
  const chosen = others.filter((p) => p.id === to);
  const leave = useLeaveWarnings({ people: chosen, day: card.dueOn, alsoCheck: others.map((p) => p.id), enabled: open });
  const { name } = request.person;

  const finish = async (relieve: boolean) => {
    const next = await answer({ relieve, assignTo: relieve ? to || null : null });
    if (!next) return;
    setOpen(false);
    setCard(next);
    if (!relieve) toast({ title: "Request declined", description: `${name} stays on ${card.ref}.` });
    else toast({ title: `${name} is relieved`, description: chosen[0] ? `${card.ref} is now with ${chosen[0].name}.` : `${name} is no longer on ${card.ref}.` });
  };

  return (
    <Alert
      tone="attention"
      icon={HandHelping}
      title={`${name} asks to be relieved`}
      actions={
        <span className="flex flex-wrap gap-2">
          <Button size="sm" icon={UserPlus} disabled={state.busy} onClick={() => setOpen(true)}>
            Reassign card
          </Button>
          <Button size="sm" variant="ghost" busy={state.busy && !open} busyLabel="Declining..." onClick={() => void finish(false)}>
            Decline request
          </Button>
        </span>
      }
    >
      <p className="m-0 whitespace-pre-wrap break-words">{request.reason}</p>
      <p className="type-meta m-0 mt-1 text-text-muted">Asked {formatDateTime(request.askedAt)}</p>
      {state.error && !open ? <p role="alert" className="m-0 mt-1">{state.error.message}</p> : null}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        icon={UserPlus}
        title={`Reassign ${card.ref}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="solid" busy={state.busy} busyLabel="Saving..." onClick={() => void finish(true)}>
              {to ? "Reassign card" : `Relieve ${name.split(" ")[0]}`}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Note size="body">{name} is taken off the card. Choose who does it instead.</Note>
          <Select
            label="Give the card to"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            options={[
              { value: "", label: "Nobody for now" },
              ...others
                .filter((p) => !leave.inactiveIds.has(p.id))
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
          <LeaveWarning lines={leave.lines} />
          {state.error ? <Alert tone="danger" urgent title="Not saved">{state.error.message}</Alert> : null}
        </div>
      </Modal>
    </Alert>
  );
}
