"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import type { FinanceTransaction } from "@big-brain/types";
import { formatDate, formatDayKey, formatTaka } from "@big-brain/shared";
import { Alert, Button, Modal, TextArea } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";

export interface VoidModalProps {
  transaction: FinanceTransaction | null;
  onClose: () => void;
  onVoided: (transaction: FinanceTransaction) => void;
}

const reasonMessage = (value: string) => (value.trim() ? undefined : "Write why it is voided, like \"Entered twice\". It goes in the history.");

/** Confirms voiding a transaction. Voiding keeps the row, struck through, and cannot be undone. */
export function VoidModal({ transaction, onClose, onVoided }: VoidModalProps) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [run, state] = useAction((id: string, why: string) => api.finance.voidTransaction(id, why));

  useEffect(() => {
    if (!transaction) return;
    setReason("");
    setError(undefined);
    state.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transaction]);

  const noun = transaction?.direction === "income" ? "income" : "expense";

  const confirm = async () => {
    if (!transaction) return;
    const message = reasonMessage(reason);
    setError(message);
    if (message) return;
    const done = await run(transaction.id, reason.trim());
    if (done) onVoided(done);
  };

  return (
    <Modal
      open={transaction !== null}
      onClose={onClose}
      role="alertdialog"
      icon={Trash2}
      className="bb-cardsheet"
      title={`Void this ${noun}?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" icon={Trash2} onClick={confirm} busy={state.busy} busyLabel="Voiding...">
            Void {noun}
          </Button>
        </>
      }
    >
      {transaction ? (
        <div className="flex flex-col gap-3">
          <p className="m-0">
            <span className="font-semibold">{transaction.description}</span>, {formatTaka(transaction.amountPoisha)} on {formatDayKey(transaction.occurredOn)}.
          </p>
          <p className="m-0">It stays on the sheet, struck through, and stops counting in every total. This cannot be undone; add a new entry if it was right after all.</p>
          <TextArea
            label="Reason"
            value={reason}
            onValueChange={(v) => {
              setReason(v);
              if (error) setError(reasonMessage(v));
            }}
            onBlur={() => setError(reasonMessage(reason))}
            error={error}
            maxRows={4}
            data-autofocus
          />
          {state.error ? (
            <Alert tone="danger" title="Not voided">
              {state.error.message}
            </Alert>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
