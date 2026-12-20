"use client";

import { useState } from "react";
import { CircleX, Eye, FilePlus2, Stamp, Undo2, X } from "lucide-react";
import { DOCUMENT_TYPES } from "@big-brain/api-client/modules/documents";
import { formatDate, formatRelative } from "@big-brain/shared";
import { REQUESTABLE_DOCUMENT_TYPES, type DocumentRequest, type RequestableDocumentTypeId } from "@big-brain/types";
import { Alert, Button, Modal, Note, Panel, Select, Skeleton, StatusTag, TextArea, TextField, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";

/*
 * Asking for a letter or certificate (salary certificate, NOC, payslip...) from My documents, and what happened to
 * each request. Admins and Superadmins see the waiting ones at the top of the Document Hub, issue them through the
 * issue sheet (the document then shows in the person's documents) or decline them with a reason.
 */

const REQUESTABLE = REQUESTABLE_DOCUMENT_TYPES.map((id) => DOCUMENT_TYPES.find((t) => t.id === id)).filter((t) => t !== undefined);

/** Waiting, Issued, Declined or Withdrawn: icon and word as well as colour. */
export function RequestStatusTag({ status, onPanel }: { status: DocumentRequest["status"]; onPanel?: boolean }) {
  if (status === "pending") return <StatusTag status="pending" onPanel={onPanel}>Waiting</StatusTag>;
  if (status === "issued") return <StatusTag status="issued" onPanel={onPanel} />;
  if (status === "declined") return <StatusTag tone="red" icon={CircleX} onPanel={onPanel}>Declined</StatusTag>;
  return <StatusTag tone="neutral" icon={Undo2} onPanel={onPanel}>Withdrawn</StatusTag>;
}

/** "an employment certificate", "a salary certificate". */
export function article(typeName: string): string {
  const name = typeName.toLowerCase();
  return `${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`;
}

/** "Asked 8 Nov · Issued 9 Nov by Farhan Mahmud". */
function timeline(r: DocumentRequest): string {
  const parts = [`Asked ${formatDate(r.requestedAt)}`];
  if (r.decidedAt) {
    const verb = r.status === "issued" ? "Issued" : r.status === "declined" ? "Declined" : "Withdrawn";
    parts.push(`${verb} ${formatDate(r.decidedAt)}${r.decidedBy ? ` by ${r.decidedBy.name}` : ""}`);
  }
  return parts.join(" · ");
}

// ---------- The person asking ----------

/** Asks for a letter or certificate. Admins and Superadmins are told; the request shows under Your requests. */
export function RequestDocumentDialog({ open, onClose, onRequested }: { open: boolean; onClose: () => void; onRequested: (request: DocumentRequest) => void }) {
  const { toast } = useToast();
  const [typeId, setTypeId] = useState<RequestableDocumentTypeId | "">("");
  const [purpose, setPurpose] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [send, sending] = useAction(() => api.documents.requestDocument({ typeId: typeId as RequestableDocumentTypeId, purpose: purpose.trim(), note: note.trim() || null }));
  const type = REQUESTABLE.find((t) => t.id === typeId);
  const close = () => {
    setTypeId("");
    setPurpose("");
    setNote("");
    setTried(false);
    sending.reset();
    onClose();
  };
  const submit = async () => {
    setTried(true);
    if (!typeId || purpose.trim().length < 3) return;
    const request = await send();
    if (!request) return;
    toast({ title: `${request.typeName} requested`, description: "The Admins are told. It shows in your documents once it is issued." });
    onRequested(request);
    close();
  };
  return (
    <Modal
      open={open}
      onClose={sending.busy ? () => undefined : close}
      icon={FilePlus2}
      title="Request a document"
      className="w-[520px]!"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={sending.busy}>
            Cancel
          </Button>
          <Button variant="solid" icon={FilePlus2} busy={sending.busy} busyLabel="Sending..." onClick={() => void submit()}>
            Send request
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Select
          label="Document"
          value={typeId}
          placeholder="Choose a document"
          onChange={(e) => setTypeId(e.target.value as RequestableDocumentTypeId)}
          options={REQUESTABLE.map((t) => ({ value: t.id, label: t.name }))}
          hint={type?.description ?? "Letters and certificates the Admins issue for you."}
          error={tried && !typeId ? "Choose the document you need." : undefined}
        />
        <TextField
          label="What it is for"
          value={purpose}
          onValueChange={setPurpose}
          maxLength={200}
          placeholder="Home loan application, City Bank"
          error={tried && purpose.trim().length < 3 ? "Say what it is for, so it can be worded right." : undefined}
        />
        <TextArea
          label="Anything else"
          optional
          value={note}
          onValueChange={setNote}
          maxLength={1000}
          rows={3}
          hint={typeId === "payslip" ? "Which month, such as October 2026." : "Who to address it to, or the date you need it by."}
        />
        {sending.error ? (
          <Alert tone="danger" title="Could not send the request" urgent>
            {sending.error.message}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}

const SHOWN = 4;

/** Your requests, newest first: waiting ones can be withdrawn, issued ones open the document. */
export function MyRequestsPanel({
  requests,
  loading,
  onRequest,
  onOpenDocument,
  onWithdrawn,
}: {
  requests: DocumentRequest[];
  loading: boolean;
  onRequest: () => void;
  onOpenDocument: (request: DocumentRequest) => void;
  onWithdrawn: (request: DocumentRequest) => void;
}) {
  const { toast } = useToast();
  const [all, setAll] = useState(false);
  const [withdraw, withdrawing] = useAction((id: string) => api.documents.withdrawRequest(id));
  const [busyId, setBusyId] = useState<string | null>(null);
  const waiting = requests.filter((r) => r.status === "pending").length;
  const shown = all ? requests : requests.slice(0, SHOWN);
  return (
    <Panel
      title="Requests"
      icon={FilePlus2}
      meta={waiting > 0 ? `${waiting} waiting` : undefined}
      actions={
        <Button size="sm" icon={FilePlus2} onClick={onRequest}>
          Request
        </Button>
      }
    >
      {loading ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading your requests">
          <Skeleton height={44} />
          <Skeleton height={44} />
        </div>
      ) : requests.length === 0 ? (
        <Note size="ui">Need a salary certificate, an NOC or a payslip? Ask here. It shows in your documents once it is issued.</Note>
      ) : (
        <>
          <ul className="m-0 flex list-none flex-col p-0" aria-label="Your document requests">
            {shown.map((r) => (
              <li key={r.id} className="flex flex-col gap-1.5 border-t border-separator py-2.5 first:border-t-0 first:pt-0">
                <span className="flex flex-wrap items-start justify-between gap-2">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="type-ui font-medium">{r.typeName}</span>
                    <span className="bb-muted type-meta">{r.purpose}</span>
                  </span>
                  <RequestStatusTag status={r.status} onPanel />
                </span>
                <span className="bb-muted type-meta">
                  {timeline(r)}
                  {r.referenceNumber ? (
                    <>
                      {" · "}
                      <span className="bb-mono">{r.referenceNumber}</span>
                    </>
                  ) : null}
                </span>
                {r.status === "declined" && r.declineReason ? <Note size="ui">{r.declineReason}</Note> : null}
                {r.status === "pending" || (r.status === "issued" && r.documentId) ? (
                  <span className="flex gap-2">
                    {r.status === "issued" ? (
                      <Button size="sm" icon={Eye} onClick={() => onOpenDocument(r)}>
                        Open document
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={Undo2}
                        busy={busyId === r.id && withdrawing.busy}
                        busyLabel="Withdrawing..."
                        onClick={async () => {
                          setBusyId(r.id);
                          const done = await withdraw(r.id);
                          setBusyId(null);
                          if (!done) return toast({ tone: "danger", title: "Could not withdraw it", description: withdrawing.error?.message });
                          toast({ title: "Request withdrawn", description: `Your ${r.typeName.toLowerCase()} request is closed.` });
                          onWithdrawn(done);
                        }}
                      >
                        Withdraw
                      </Button>
                    )}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {requests.length > SHOWN ? (
            <Button size="sm" variant="ghost" className="mt-2" onClick={() => setAll((a) => !a)}>
              {all ? "Show fewer" : `Show all ${requests.length}`}
            </Button>
          ) : null}
        </>
      )}
    </Panel>
  );
}

// ---------- Admins and Superadmins ----------

/** Document Hub: every request waiting, with Issue (the issue sheet, filled in from the request) and Decline. */
export function RequestsBanner({ requests, onIssue, onDeclined }: { requests: DocumentRequest[]; onIssue: (request: DocumentRequest) => void; onDeclined: () => void }) {
  const { viewer } = useViewer();
  const [declining, setDeclining] = useState<DocumentRequest | null>(null);
  if (requests.length === 0) return null;
  return (
    <>
      <Alert tone="attention" icon={FilePlus2} title={`${requests.length} document ${requests.length === 1 ? "request" : "requests"} waiting`}>
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0" aria-label="Document requests waiting">
          {requests.map((r) => {
            const mine = r.person.id === viewer.id;
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span className="flex min-w-0 flex-1 basis-60 flex-col">
                  <span>
                    <b className="font-semibold">{mine ? "You" : r.person.name}</b> asked for {article(r.typeName)}
                    <span className="bb-muted"> · {formatRelative(r.requestedAt)}</span>
                  </span>
                  <span className="bb-muted type-meta">
                    {r.purpose}
                    {r.note ? ` · ${r.note}` : ""}
                  </span>
                </span>
                {mine ? (
                  <span className="bb-muted type-meta">Another Admin issues it</span>
                ) : (
                  <span className="flex gap-2">
                    <Button size="sm" variant="solid" icon={Stamp} onClick={() => onIssue(r)}>
                      Issue
                    </Button>
                    <Button size="sm" variant="secondary" icon={X} onClick={() => setDeclining(r)}>
                      Decline
                    </Button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </Alert>
      {declining ? (
        <DeclineRequestDialog
          request={declining}
          onClose={() => setDeclining(null)}
          onDeclined={() => {
            setDeclining(null);
            onDeclined();
          }}
        />
      ) : null}
    </>
  );
}

/** Asks why, then declines the request; the person is told the reason. Used here and on the Approvals page. */
export function DeclineRequestDialog({ request, onClose, onDeclined }: { request: DocumentRequest; onClose: () => void; onDeclined: () => void }) {
  const { toast } = useToast();
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [decline, declining] = useAction(() => api.documents.declineRequest(request.id, reason.trim()));
  const short = reason.trim().length < 5;
  return (
    <Modal
      open
      onClose={declining.busy ? () => undefined : onClose}
      icon={X}
      iconTone="danger"
      title={`Decline ${request.person.name}'s request?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={declining.busy}>
            Cancel
          </Button>
          <Button
            variant="danger"
            busy={declining.busy}
            busyLabel="Declining..."
            onClick={async () => {
              setTried(true);
              if (short) return;
              if (!(await decline())) return;
              toast({ title: "Request declined", description: `${request.person.name} is told why.` });
              onDeclined();
            }}
          >
            Decline request
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="m-0">
          {request.typeName}, for: {request.purpose}. They are told the reason, and can ask again.
        </p>
        <TextArea
          label="Reason"
          value={reason}
          onValueChange={setReason}
          maxLength={500}
          rows={3}
          placeholder="Ask HR for the bank's format first, then send it again."
          error={tried && short ? "Say why, so they know what to do next." : undefined}
        />
        {declining.error ? (
          <Alert tone="danger" title="That did not work" urgent>
            {declining.error.message}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
