"use client";

import { useState } from "react";
import { CircleCheck, ShieldAlert, Trash2, Undo2, X } from "lucide-react";
import { formatRelative } from "@big-brain/shared";
import type { HubItem, LibraryDeletionRequest } from "@big-brain/types";
import { Alert, Button, TextArea, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { ConfirmModal } from "@/modules/people/components/confirm-modal";

/*
 * Deleting an organisation file (Superadmins). An ordinary file is deleted at once after a confirmation. A
 * confidential one is never deleted by one person: the first Superadmin asks, every other Superadmin is told, and a
 * different Superadmin approves (or declines) it from the file or from the Documents page.
 */

/** The "Delete file" button and its confirmation, for the file's sheet. */
export function DeleteButton({ item, onRequested, onDeleted }: { item: HubItem; onRequested: (request: LibraryDeletionRequest) => void; onDeleted: () => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [remove, removing] = useAction(() => api.documents.deleteLibraryItem(item.id));
  const confidential = item.confidential;
  // While a request is waiting, the notice above has the buttons; there is nothing more to ask.
  if (item.deletion) return null;

  const close = () => {
    setOpen(false);
    removing.reset();
  };
  const confirm = async () => {
    const result = await remove();
    if (!result) return;
    close();
    if (result.status === "deleted") {
      toast({ title: "File deleted", description: `${item.title} is gone from the Hub.` });
      onDeleted();
    } else {
      toast({ title: "Waiting for a second Superadmin", description: "Nothing is deleted yet. The other Superadmins were told, and one of them has to approve." });
      onRequested(result.request);
    }
  };

  return (
    <>
      <Button variant="danger" icon={Trash2} onClick={() => setOpen(true)}>
        Delete file
      </Button>
      <ConfirmModal
        open={open}
        onClose={close}
        icon={confidential ? ShieldAlert : Trash2}
        title={confidential ? `Ask to delete ${item.title}?` : `Delete ${item.title}?`}
        confirmLabel={confidential ? "Ask for approval" : "Delete file"}
        danger
        busy={removing.busy}
        busyLabel={confidential ? "Asking..." : "Deleting..."}
        error={removing.error?.message}
        onConfirm={() => void confirm()}
      >
        {confidential
          ? "This file is confidential, so one Superadmin cannot delete it alone. Nothing is deleted yet. Every other Superadmin is told, and the file is deleted only when a different Superadmin approves."
          : "It disappears from the Hub for everyone. The stored file is kept, and the deletion is recorded in the audit log."}
      </ConfirmModal>
    </>
  );
}

/**
 * The waiting request, on the file. The Superadmin who asked can take it back; any other Superadmin can approve
 * (the file is deleted) or decline (it stays, with an optional reason sent back).
 */
export function DeletionNotice({ item, onSettled }: { item: HubItem; onSettled: (deleted: boolean) => void }) {
  const { viewer } = useViewer();
  const { toast } = useToast();
  const request = item.deletion;
  const [declining, setDeclining] = useState(false);
  const [approving, setApproving] = useState(false);
  const [reason, setReason] = useState("");
  const [approve, approveState] = useAction((id: string) => api.documents.approveDeletion(id).then(() => true as const));
  const [decline, declineState] = useAction((id: string, note: string) => api.documents.declineDeletion(id, note).then(() => true as const));
  const [withdraw, withdrawState] = useAction((id: string) => api.documents.withdrawDeletion(id).then(() => true as const));
  if (!request) return null;
  const mine = request.requestedBy.id === viewer.id;
  const asked = formatRelative(request.requestedAt).toLowerCase();

  if (mine) {
    return (
      <Alert
        tone="attention"
        icon={ShieldAlert}
        title="Waiting for a second Superadmin"
        actions={
          <Button
            size="sm"
            variant="secondary"
            icon={Undo2}
            busy={withdrawState.busy}
            busyLabel="Withdrawing..."
            onClick={async () => {
              if (!(await withdraw(request.id))) return;
              toast({ title: "Request withdrawn", description: "The file stays." });
              onSettled(false);
            }}
          >
            Withdraw
          </Button>
        }
      >
        You asked to delete this file {asked}. It is deleted only when a different Superadmin approves.
        {withdrawState.error ? ` ${withdrawState.error.message}` : ""}
      </Alert>
    );
  }

  return (
    <>
      <Alert
        tone="danger"
        icon={ShieldAlert}
        title={`${request.requestedBy.name} asked to delete this file`}
        urgent
        actions={
          <span className="flex flex-wrap gap-2">
            <Button size="sm" variant="danger" icon={CircleCheck} onClick={() => setApproving(true)}>
              Approve and delete
            </Button>
            <Button size="sm" variant="secondary" icon={X} onClick={() => setDeclining(true)}>
              Decline
            </Button>
          </span>
        }
      >
        This confidential file is deleted only if you approve it. They asked {asked}.
      </Alert>
      <ConfirmModal
        open={approving}
        onClose={() => {
          setApproving(false);
          approveState.reset();
        }}
        icon={Trash2}
        title={`Delete ${item.title}?`}
        confirmLabel="Approve and delete"
        danger
        busy={approveState.busy}
        busyLabel="Deleting..."
        error={approveState.error?.message}
        onConfirm={async () => {
          if (!(await approve(request.id))) return;
          setApproving(false);
          toast({ title: "File deleted", description: `${request.requestedBy.name} is told.` });
          onSettled(true);
        }}
      >
        {request.requestedBy.name} asked to delete this confidential file. If you approve, it disappears from the Hub. This is recorded in the audit log.
      </ConfirmModal>
      <ConfirmModal
        open={declining}
        onClose={() => {
          setDeclining(false);
          declineState.reset();
        }}
        icon={X}
        title="Keep this file?"
        confirmLabel="Decline"
        busy={declineState.busy}
        busyLabel="Declining..."
        error={declineState.error?.message}
        onConfirm={async () => {
          if (!(await decline(request.id, reason))) return;
          setDeclining(false);
          setReason("");
          toast({ title: "Request declined", description: `The file stays. ${request.requestedBy.name} is told.` });
          onSettled(false);
        }}
      >
        <span className="flex flex-col gap-3">
          <span>{request.requestedBy.name} is told that the file is kept. You can say why.</span>
          <TextArea label="Reason" optional value={reason} onValueChange={setReason} maxLength={300} rows={3} />
        </span>
      </ConfirmModal>
    </>
  );
}

/** Documents page: every deletion waiting for a second Superadmin, with a way into each file. */
export function DeletionRequestsBanner({ requests, onOpen }: { requests: LibraryDeletionRequest[]; onOpen: (request: LibraryDeletionRequest) => void }) {
  const { viewer } = useViewer();
  if (requests.length === 0) return null;
  const forMe = requests.filter((r) => r.requestedBy.id !== viewer.id);
  return (
    <Alert
      tone={forMe.length > 0 ? "danger" : "attention"}
      icon={ShieldAlert}
      title={forMe.length > 0 ? `${forMe.length} ${forMe.length === 1 ? "file needs" : "files need"} your approval to be deleted` : "Waiting for a second Superadmin"}
    >
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {requests.map((r) => {
          const mine = r.requestedBy.id === viewer.id;
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-0 flex-1">
                <b className="font-semibold">{r.itemTitle}</b>
                <span className="bb-muted">
                  {" "}
                  {mine ? "You asked" : `${r.requestedBy.name} asked`} {formatRelative(r.requestedAt).toLowerCase()}
                </span>
              </span>
              <Button size="sm" variant={mine ? "secondary" : "default"} onClick={() => onOpen(r)}>
                {mine ? "Open" : "Review"}
              </Button>
            </li>
          );
        })}
      </ul>
    </Alert>
  );
}
