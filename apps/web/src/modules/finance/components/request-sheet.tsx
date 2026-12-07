"use client";

import { useRef, useState } from "react";
import { Banknote, CircleCheck, CircleX, Undo2 } from "lucide-react";
import type { ExpenseRequest as ExpenseRequestRecord } from "@big-brain/types";
import { Button, ExpenseRequest, type ExpenseBusyAction, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { Sheet, SheetActions } from "@/shell/sheet";
import { requestPermissions } from "../lib/finance-view";
import { MarkPaidModal } from "./mark-paid-modal";
import { useDownloadFile } from "@/shared/files/use-download-file";
import { useOpenFile } from "@/shared/files/use-open-file";
import { toRequestData } from "./request-data";

export interface RequestSheetProps {
  /** The request to show; null closes the sheet. */
  id: string | null;
  onClose: () => void;
  /** After approve, reject or mark paid. */
  onChanged: (request: ExpenseRequestRecord) => void;
  /** After the requester withdraws it. */
  onWithdrawn: (request: ExpenseRequestRecord) => void;
}

/** One request from submit to paid, with the next action for the viewer. */
export function RequestSheet({ id, onClose, onChanged, onWithdrawn }: RequestSheetProps) {
  const { viewer } = useViewer();
  const { toast } = useToast();
  const request = useResource(() => (id ? api.finance.getRequest(id) : Promise.resolve(null)), [id]);
  const [busy, setBusy] = useState<ExpenseBusyAction | undefined>();
  const [withdrawing, setWithdrawing] = useState(false);
  const [paying, setPaying] = useState<ExpenseRequestRecord | null>(null);
  const { open: openFile } = useOpenFile();
  const { download: downloadFile } = useDownloadFile();
  // The button that was pressed is gone once the status changes; keep focus (and Escape) inside the sheet.
  const bodyRef = useRef<HTMLDivElement>(null);
  const keepFocus = () => requestAnimationFrame(() => {
    if (!bodyRef.current?.contains(document.activeElement)) bodyRef.current?.focus();
  });

  const data = request.status === "ready" ? request.data : null;
  const can = data ? requestPermissions(data, viewer) : null;
  const receiptId = data?.receipt.fileId;

  const act = async (action: ExpenseBusyAction, run: () => Promise<ExpenseRequestRecord>, title: string, icon: typeof CircleCheck) => {
    setBusy(action);
    try {
      const updated = await run();
      request.setData(updated);
      onChanged(updated);
      toast({ tone: action === "reject" ? "attention" : "success", icon, title });
    } catch (error) {
      toast({ tone: "danger", title: "That did not work", description: error instanceof Error ? error.message : "Try again in a moment." });
      request.reload();
    } finally {
      setBusy(undefined);
      keepFocus();
    }
  };

  const withdraw = async () => {
    if (!data) return;
    setWithdrawing(true);
    try {
      await api.finance.withdrawRequest(data.id);
      onWithdrawn(data);
    } catch (error) {
      toast({ tone: "danger", title: "Not withdrawn", description: error instanceof Error ? error.message : "Try again in a moment." });
    } finally {
      setWithdrawing(false);
    }
  };

  let actions;
  if (data && can?.canMarkPaid) {
    actions = (
      <Button variant="solid" icon={Banknote} onClick={() => setPaying(data)}>
        Mark paid...
      </Button>
    );
  } else if (data && can?.canWithdraw) {
    actions = (
      <Button variant="secondary" icon={Undo2} onClick={withdraw} busy={withdrawing} busyLabel="Withdrawing...">
        Withdraw request
      </Button>
    );
  }

  return (
    <>
      <Sheet open={id !== null} onClose={onClose} title={data ? `Expense request ${data.reference}` : "Expense request"} className="max-w-[520px]!">
        <div className="p-4 outline-none" ref={bodyRef} tabIndex={-1}>
          {request.status === "loading" ? (
            <ExpenseRequest bare request={PLACEHOLDER} loading />
          ) : request.status === "error" ? (
            <ExpenseRequest bare request={PLACEHOLDER} error={request.error.message} onRetry={request.error.code === "not_found" ? undefined : request.reload} />
          ) : data ? (
            <ExpenseRequest
              bare
              request={toRequestData(data)}
              canApprove={can?.canApprove ?? false}
              onApprove={() => act("approve", () => api.finance.approveRequest(data.id), `${data.reference} approved`, CircleCheck)}
              onReject={(reason) => act("reject", () => api.finance.rejectRequest(data.id, reason), `${data.reference} rejected`, CircleX)}
              onPayNow={can?.canPayNow ? () => setPaying(data) : undefined}
              busy={busy}
              actions={actions}
              footSlot={(foot) => <SheetActions>{foot}</SheetActions>}
              onViewReceipt={() => void openFile(data.id, data.receipt.name, () => (receiptId ? api.files.url(receiptId) : Promise.reject(new Error("This receipt has no stored file."))))}
              onDownloadReceipt={receiptId ? () => void downloadFile(data.id, data.receipt.name, () => api.files.url(receiptId, { download: true })) : undefined}
            />
          ) : null}
          {data?.paidFrom ? (
            <p className="bb-muted type-meta m-0 mt-3">
              Paid from {data.paidFrom.fundName}, {data.paidFrom.budgetHeadName}.
            </p>
          ) : null}
        </div>
      </Sheet>
      <MarkPaidModal
        request={paying}
        onClose={() => {
          setPaying(null);
          keepFocus();
        }}
        onPaid={(updated, approvedToo) => {
          setPaying(null);
          keepFocus();
          request.setData(updated);
          onChanged(updated);
          toast({ tone: "success", icon: Banknote, title: approvedToo ? `${updated.reference} approved and paid` : `${updated.reference} paid`, description: updated.paidFrom ? `Recorded in ${updated.paidFrom.fundName}, ${updated.paidFrom.budgetHeadName}.` : undefined });
        }}
      />
    </>
  );
}

/** Shape for the loading and error states, which do not read it. */
const PLACEHOLDER = {
  id: "",
  reference: "",
  purpose: "",
  amountPoisha: 0,
  requester: { id: "", name: "", role: { name: "", color: "" } },
  submittedAt: 0,
  status: "pending" as const,
};
