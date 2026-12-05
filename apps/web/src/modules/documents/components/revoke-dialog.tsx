"use client";

import { useState } from "react";
import { CircleX } from "lucide-react";
import type { DocumentRecord } from "@big-brain/types";
import { Alert, Button, Modal, TextArea } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";

const MIN_REASON = 10;

function reasonError(value: string): string | undefined {
  const length = value.trim().length;
  if (length === 0) return "Say why it is revoked. The reason stays on record.";
  if (length < MIN_REASON) return `Add a little more: at least ${MIN_REASON} characters.`;
  return undefined;
}

export interface RevokeDialogProps {
  /** The document to revoke, or null when closed. */
  document: Pick<DocumentRecord, "id" | "title" | "referenceNumber"> & { personName?: string };
  onClose: () => void;
  onRevoked: (doc: DocumentRecord) => void;
}

/**
 * Confirms a revoke. It cannot be undone, so this is one of the few places
 * that asks first; the button repeats the verb and is never the default.
 */
export function RevokeDialog({ document: doc, onClose, onRevoked }: RevokeDialogProps) {
  const [reason, setReason] = useState("");
  const [showError, setShowError] = useState(false);
  const [revoke, { busy, error }] = useAction((id: string, why: string) => api.documents.revoke(id, why));

  const submit = async () => {
    if (reasonError(reason)) {
      setShowError(true);
      return;
    }
    const result = await revoke(doc.id, reason.trim());
    if (result) onRevoked(result);
  };

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      role="alertdialog"
      icon={CircleX}
      className="bb-cardsheet bb-docmodal"
      title={`Revoke ${doc.title.toLowerCase()} ${doc.referenceNumber ?? ""}?`.replace(/\s+\?$/, "?")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Keep document
          </Button>
          <Button variant="danger" icon={CircleX} busy={busy} busyLabel="Revoking..." onClick={submit}>
            Revoke document
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="m-0">
          This cannot be undone. The document stays on record{doc.personName ? ` in ${doc.personName}'s folder` : ""}, and
          anyone who checks it on the verify page will see that it was revoked. To correct a document, revoke it and issue a
          new one.
        </p>
        <TextArea
          label="Reason"
          hint="Kept with the document and in the audit log."
          value={reason}
          onValueChange={(value) => {
            setReason(value);
            if (showError && !reasonError(value)) setShowError(false);
          }}
          validate={reasonError}
          error={showError ? reasonError(reason) : undefined}
          maxRows={5}
          limit={300}
          data-autofocus
        />
        {error && (
          <Alert tone="danger" title="Could not revoke the document">
            {error.message}
          </Alert>
        )}
      </div>
    </Modal>
  );
}
