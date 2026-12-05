"use client";

import { useEffect, useMemo, useState } from "react";
import { Banknote, Landmark, PiggyBank, RotateCcw } from "lucide-react";
import type { ExpenseRequest, Fund } from "@big-brain/types";
import { formatTaka } from "@big-brain/shared";
import { Alert, Button, Modal, Select, Skeleton } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { remainingText } from "../lib/finance-view";

export interface MarkPaidModalProps {
  request: ExpenseRequest | null;
  onClose: () => void;
  /** `approvedToo` is true when a pending request was approved and paid in one step. */
  onPaid: (request: ExpenseRequest, approvedToo: boolean) => void;
}

/**
 * Picks the fund and budget head a request is paid from, then records the payment.
 * An approved request is paid; a pending one is approved and paid in one step ("Pay now").
 */
export function MarkPaidModal({ request, onClose, onPaid }: MarkPaidModalProps) {
  const open = request !== null;
  const payNow = request?.status === "pending";
  const funds = useResource(() => (open ? api.finance.funds() : Promise.resolve([] as Fund[])), [open]);
  const [fundId, setFundId] = useState("");
  const [headId, setHeadId] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [pay, payState] = useAction((id: string, fund: string, head: string) => api.finance.markPaid(id, { fundId: fund, budgetHeadId: head }));

  const list = useMemo(() => (funds.status === "ready" ? funds.data : []), [funds.status, funds.data]);

  // Suggest a fund from the request's entity with the suggested head.
  useEffect(() => {
    if (!request || list.length === 0) return;
    const sameEntity = list.filter((f) => f.entityId === request.entityId);
    const withHead = sameEntity.find((f) => f.heads.some((h) => h.name === request.suggestedHead));
    const fund = withHead ?? sameEntity[0] ?? list[0];
    setFundId(fund?.id ?? "");
    setHeadId(fund?.heads.find((h) => h.name === request.suggestedHead)?.id ?? "");
    setFieldError(undefined);
    payState.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, list]);

  const fund = list.find((f) => f.id === fundId);
  const head = fund?.heads.find((h) => h.id === headId);
  const after = head && request ? head.remainingPoisha - request.amountPoisha : null;

  const confirm = async () => {
    if (!request) return;
    if (!fund || !head) {
      setFieldError("Pick the budget head the money came from.");
      return;
    }
    const done = await pay(request.id, fund.id, head.id);
    if (done) onPaid(done, payNow);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={Banknote}
      iconTone="success"
      className="bb-cardsheet"
      title={request ? (payNow ? `Approve and pay ${request.reference}?` : `Mark ${request.reference} paid?`) : "Mark paid"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={Banknote} onClick={confirm} busy={payState.busy} busyLabel="Recording..." disabled={funds.status !== "ready"}>
            {payNow ? "Approve and pay" : "Mark paid"}
          </Button>
        </>
      }
    >
      {request ? (
        <div className="flex flex-col gap-4">
          <p className="m-0">
            {formatTaka(request.amountPoisha)} to {request.requester.name}
            {request.project ? ` for ${request.project.name}` : request.projectOther ? ` for ${request.projectOther}` : ""}.{" "}
            {payNow ? "This approves the request and records" : "This records"} an expense dated today in the fund you pick, and {request.requester.name.split(" ")[0]} sees the request as paid.
          </p>
          {funds.status === "loading" ? (
            <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading funds">
              <Skeleton shape="block" height={60} />
              <Skeleton shape="block" height={60} />
            </div>
          ) : funds.status === "error" ? (
            <Alert
              tone="danger"
              title="Could not load funds"
              actions={
                <Button size="sm" variant="secondary" icon={RotateCcw} onClick={funds.reload}>
                  Retry
                </Button>
              }
            >
              {funds.error.message}
            </Alert>
          ) : list.length === 0 ? (
            <Alert tone="attention" title="No funds yet">
              Add a fund with budget heads before paying requests.
            </Alert>
          ) : (
            <>
              <Select
                label="Fund"
                icon={Landmark}
                value={fundId}
                onChange={(event) => {
                  setFundId(event.target.value);
                  const next = list.find((f) => f.id === event.target.value);
                  setHeadId(next?.heads.find((h) => h.name === (head?.name ?? request.suggestedHead))?.id ?? "");
                }}
                options={list.map((f) => ({ value: f.id, label: `${f.name} (${f.entityId === "lab" ? "Lab" : "Company"})` }))}
              />
              <Select
                label="Budget head"
                icon={PiggyBank}
                placeholder="Choose a budget head"
                value={headId}
                onChange={(event) => {
                  setHeadId(event.target.value);
                  if (event.target.value) setFieldError(undefined);
                }}
                onBlur={() => setFieldError(headId ? undefined : "Pick the budget head the money came from.")}
                hint={head ? `${head.name}: ${remainingText(head)} before this payment.` : request.suggestedHead ? `${request.requester.name.split(" ")[0]} suggested ${request.suggestedHead}.` : undefined}
                error={fieldError}
                options={(fund?.heads ?? []).map((h) => ({ value: h.id, label: h.name }))}
              />
              {after !== null && after < 0 ? (
                <Alert tone="attention" title={`${head?.name} goes over budget`}>
                  After this payment it is over by {formatTaka(-after)}. You can still pay it; the head shows as over budget.
                </Alert>
              ) : null}
            </>
          )}
          {payState.error ? (
            <Alert tone="danger" title={payState.error.code === "conflict" ? "Not paid" : "Could not record the payment"}>
              {payState.error.message}
            </Alert>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
