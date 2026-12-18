"use client";

import { useEffect, useState } from "react";
import { CircleCheck, CircleX, Info } from "lucide-react";
import type { FundOpportunity } from "@big-brain/types";
import { dhakaDayKey, formatMoney, suggestFundCode } from "@big-brain/shared";
import { Alert, Button, DateField, Modal, MoneyField, Note, TextArea, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { defaultDates } from "../lib/tracker-view";

/** Approve a call: confirm the award, code and dates; the fund opens in Finance in the same step. */
export function ApproveModal({ card, onClose, onApproved }: { card: FundOpportunity | null; onClose: () => void; onApproved: (card: FundOpportunity) => void }) {
  const today = dhakaDayKey(Date.now());
  const [name, setName] = useState("");
  const [total, setTotal] = useState<number | null>(null);
  const [code, setCode] = useState("");
  const [dates, setDates] = useState(defaultDates(today));
  const [error, setError] = useState<string | undefined>();
  const [approve, state] = useAction((id: string) =>
    api.fundTracker.approve(id, { name: name.trim(), totalPoisha: total ?? 0, startsOn: dates.startsOn, endsOn: dates.endsOn, code: code.trim() || null }),
  );

  useEffect(() => {
    if (!card) return;
    setName(card.title);
    // Funds are kept in taka: a call in another currency leaves the award for the approver to enter in taka.
    setTotal(card.currency === "BDT" ? card.amountPoisha : null);
    setCode(suggestFundCode(card.title));
    setDates(defaultDates(dhakaDayKey(Date.now())));
    setError(undefined);
    state.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card]);

  const submit = async () => {
    if (!card) return;
    if (name.trim().length < 2) return setError("Enter the project title.");
    if (total === null || total < 0) return setError("Enter the award amount.");
    if (code.trim() && !/^[A-Za-z0-9]{2,8}$/.test(code.trim())) return setError("Use 2 to 8 letters or digits for the code, like HT.");
    if (dates.endsOn < dates.startsOn) return setError("The end date must be on or after the start date.");
    setError(undefined);
    const done = await approve(card.id);
    if (done) onApproved(done);
  };

  return (
    <Modal
      open={card !== null}
      onClose={onClose}
      icon={CircleCheck}
      iconTone="success"
      title="Approve and open a fund?"
      className="w-[560px]!"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={CircleCheck} onClick={submit} busy={state.busy} busyLabel="Opening the fund...">
            Approve and open fund
          </Button>
        </>
      }
    >
      {card ? (
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Note size="body">The fund opens in Finance. Add the PI, RAs and award ID there with Edit details.</Note>
          <TextField label="Project title" value={name} onValueChange={setName} maxLength={120} data-autofocus />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <MoneyField
              label="Total award amount"
              value={total}
              onValueChange={setTotal}
              hint={card.currency === "BDT" ? "From the card. Change it if the award differs." : `The call is in ${card.currency} (${formatMoney(card.amountPoisha, card.currency)}). Funds are kept in taka, so enter the award in taka.`}
            />
            <TextField label="Fund code" optional value={code} onValueChange={(v) => setCode(v.toUpperCase())} hint="Expense IDs start with it." maxLength={8} />
            <DateField label="Starts on" value={dates.startsOn} today={today} onValueChange={(startsOn) => setDates((d) => ({ ...d, startsOn }))} />
            <DateField label="Ends on" value={dates.endsOn} today={today} onValueChange={(endsOn) => setDates((d) => ({ ...d, endsOn }))} />
          </div>
          <p className="m-0 flex items-start gap-2 rounded-control bg-surface-raised px-3 py-2 type-meta fui:hidden">
            <Info className="bb-ico mt-0.5 flex-none text-text-muted" aria-hidden />
            The fund starts with the five categories: RA salary, Equipment, Data collection, Transportation and Others.
          </p>
          <Note className="standard:hidden">The fund starts with the five categories: RA salary, Equipment, Data collection, Transportation and Others.</Note>
          {error || state.error ? (
            <Alert tone="danger" title="Not approved yet">
              {error ?? state.error?.message}
            </Alert>
          ) : null}
        </form>
      ) : null}
    </Modal>
  );
}

/** Reject a call with an optional reason shown on the card. */
export function RejectModal({ card, onClose, onRejected }: { card: FundOpportunity | null; onClose: () => void; onRejected: (card: FundOpportunity) => void }) {
  const [reason, setReason] = useState("");
  const [reject, state] = useAction((id: string) => api.fundTracker.move(id, { stage: "rejected", reason: reason.trim() || null }));

  useEffect(() => {
    if (!card) return;
    setReason("");
    state.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card]);

  const submit = async () => {
    if (!card) return;
    const done = await reject(card.id);
    if (done) onRejected(done);
  };

  return (
    <Modal
      open={card !== null}
      onClose={onClose}
      icon={CircleX}
      title={card ? `Mark ${card.title} as not funded?` : "Mark as not funded"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={CircleX} onClick={submit} busy={state.busy} busyLabel="Moving...">
            Move to Rejected
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <TextArea label="Reason" optional value={reason} onValueChange={setReason} maxRows={4} placeholder="Outside this year's focus area" hint="Shown on the card. You can move it back to Found later." />
        {state.error ? (
          <Alert tone="danger" title="Not moved">
            {state.error.message}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
