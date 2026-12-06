"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarCheck, Pencil, RotateCcw, SendHorizontal } from "lucide-react";
import type { LeavePart, LeaveRequest, LeaveType, Person } from "@big-brain/types";
import { Alert, Button, DateField, FileDrop, Modal, SegmentedControl, Select, Skeleton, TextArea, type FileDropItem } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { hasLeaveErrors, PART_LABEL, partToSend, REASON_MAX, validateLeave, type LeaveDraft, type LeaveErrors } from "../lib/leave-view";
import { PreviewNote } from "./preview-note";
import { useLeavePreview } from "./use-leave-preview";

export interface RequestFormModalProps {
  open: boolean;
  onClose: () => void;
  /** "ask": the signed-in person asks. "record": a Superadmin records leave someone already took (approved at once). */
  mode?: "ask" | "record";
  onSent: (request: LeaveRequest) => void;
}

const ATTACHMENT_ACCEPT = [".pdf", ".jpg", ".jpeg", ".png", ".heic"];
const ATTACHMENT_MAX = 10 * 1024 * 1024;
const EMPTY: LeaveDraft = { typeId: "", start: "", end: "", part: "full", reason: "", coverUserId: "", personId: "" };

interface Options {
  types: LeaveType[];
  people: Person[];
}

/** Types the person can ask for (the API decides: maternity only when eligible), or every live type when recording. */
async function loadOptions(mode: "ask" | "record"): Promise<Options> {
  const [people, types] = await Promise.all([
    api.people.list(),
    mode === "ask" ? api.leave.me().then((me) => me.balances.map((b) => b.type)) : api.leave.listTypes().then((all) => all.filter((t) => !t.retired)),
  ]);
  return { people: people.filter((p) => p.status === "active"), types };
}

/**
 * "Ask for leave" and "Record leave". Type, first and last day (or one day: full, morning or afternoon), reason,
 * an optional medical note or other file, and an optional cover person. Validates on blur. While asking, the API
 * works out the days and balance on every change and the form cannot be sent while it shows a problem.
 */
export function RequestFormModal({ open, onClose, mode = "ask", onSent }: RequestFormModalProps) {
  const { viewer } = useViewer();
  const [draft, setDraft] = useState<LeaveDraft>(EMPTY);
  const [errors, setErrors] = useState<LeaveErrors>({});
  const [file, setFile] = useState<File | null>(null);
  const options = useResource(() => (open ? loadOptions(mode) : Promise.resolve(null)), [open, mode]);
  const preview = useLeavePreview(open && mode === "ask", { typeId: draft.typeId, start: draft.start, end: draft.end, part: draft.part });
  const [send, sendState] = useAction(async (d: LeaveDraft, attachment: File | null) => {
    const attachmentFileId = attachment ? await api.leave.uploadAttachment(attachment, attachment.name) : null;
    const input = { typeId: d.typeId, start: d.start, end: d.end, part: partToSend(d), reason: d.reason.trim(), attachmentFileId, coverUserId: d.coverUserId || null };
    return mode === "record" ? api.leave.record({ ...input, userId: d.personId }) : api.leave.createRequest(input);
  });

  useEffect(() => {
    if (!open) return;
    setDraft(EMPTY);
    setErrors({});
    setFile(null);
    sendState.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode]);

  const ready = options.status === "ready" ? options.data : null;
  const subjectId = mode === "record" ? draft.personId : viewer.id;
  const covers = useMemo(() => (ready ? ready.people.filter((p) => p.id !== subjectId) : []), [ready, subjectId]);
  const problem = preview.status === "ready" ? preview.preview.problem : preview.status === "error" ? preview.message : null;
  const single = draft.start !== "" && draft.start === draft.end;

  const check = (next: LeaveDraft, only?: keyof LeaveErrors) => {
    const fresh = validateLeave(next, mode);
    setErrors((current) => {
      const out: LeaveErrors = {};
      for (const key of Object.keys(current) as (keyof LeaveErrors)[]) if (fresh[key]) out[key] = fresh[key];
      if (only && fresh[only]) out[only] = fresh[only];
      return out;
    });
  };

  const update = (patch: Partial<LeaveDraft>, blurred?: keyof LeaveErrors) => {
    const next = { ...draft, ...patch };
    // Picking the first day also sets the last day, so one day takes one pick.
    if (patch.start && (!next.end || next.end < patch.start)) next.end = patch.start;
    if (patch.personId !== undefined && next.coverUserId === patch.personId) next.coverUserId = "";
    setDraft(next);
    check(next, blurred);
  };

  const submit = async () => {
    const all = validateLeave(draft, mode);
    setErrors(all);
    if (hasLeaveErrors(all)) {
      document.querySelector<HTMLElement>("[data-leave-form] [aria-invalid='true']")?.focus();
      return;
    }
    const done = await send(draft, file);
    if (done) onSent(done);
  };

  const fileItem: FileDropItem | null = file ? { id: "attachment", name: file.name, size: file.size, type: file.type, status: "ready", file } : null;
  const recording = mode === "record";

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={recording ? Pencil : CalendarCheck}
      title={recording ? "Record leave" : "Ask for leave"}
      className="bb-cardsheet w-[600px]!"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="solid"
            icon={recording ? Pencil : SendHorizontal}
            onClick={submit}
            busy={sendState.busy}
            busyLabel={recording ? "Recording..." : "Sending..."}
            disabled={options.status !== "ready" || (!recording && (preview.status === "loading" || problem !== null))}
          >
            {recording ? "Record leave" : "Send request"}
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" noValidate data-leave-form onSubmit={(event) => event.preventDefault()}>
        <p className="bb-muted m-0">
          {recording
            ? "For leave someone took without asking first. It is approved at once and counts against their balance."
            : "A Superadmin approves it and you will be told. Weekends and company holidays do not use your days."}
        </p>
        {options.status === "loading" ? (
          <div aria-busy="true" aria-label="Loading the form" className="flex flex-col gap-4">
            <Skeleton shape="block" height={56} />
            <Skeleton shape="block" height={56} />
          </div>
        ) : options.status === "error" ? (
          <Alert
            tone="danger"
            title="Could not load the form"
            actions={
              <Button size="sm" variant="secondary" icon={RotateCcw} onClick={options.reload}>
                Retry
              </Button>
            }
          >
            {options.error.message}
          </Alert>
        ) : ready ? (
          <>
            {recording ? (
              <Select
                label="Person"
                placeholder="Choose a person"
                value={draft.personId}
                onChange={(event) => update({ personId: event.target.value }, "personId")}
                onBlur={() => check(draft, "personId")}
                error={errors.personId}
                options={ready.people.map((p) => ({ value: p.id, label: p.name }))}
              />
            ) : null}
            <Select
              label="Leave type"
              placeholder="Choose a type"
              value={draft.typeId}
              onChange={(event) => update({ typeId: event.target.value }, "typeId")}
              onBlur={() => check(draft, "typeId")}
              error={errors.typeId}
              options={ready.types.map((t) => ({ value: t.id, label: t.name }))}
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <DateField label="First day" value={draft.start} onValueChange={(start) => update({ start })} onBlur={() => check(draft, "start")} error={errors.start} />
              <DateField label="Last day" value={draft.end} min={draft.start || undefined} onValueChange={(end) => update({ end })} onBlur={() => check(draft, "end")} error={errors.end} />
            </div>
            {single ? (
              <div className="flex flex-col gap-2">
                <span className="bb-label">Length of the day</span>
                <SegmentedControl
                  label="Length of the day"
                  value={draft.part}
                  onValueChange={(part: LeavePart) => update({ part })}
                  options={(["full", "am", "pm"] as const).map((value) => ({ value, label: PART_LABEL[value] }))}
                  className="self-start"
                />
              </div>
            ) : null}
            {!recording ? <PreviewNote state={preview} /> : null}
            <TextArea
              label="Reason"
              value={draft.reason}
              onValueChange={(reason) => update({ reason })}
              onBlur={() => check(draft, "reason")}
              error={errors.reason}
              limit={REASON_MAX}
              placeholder="Family wedding out of town"
              maxRows={5}
            />
            <Select
              label="Cover person"
              optional
              hint="Someone who looks after your work while you are away."
              placeholder="Nobody"
              value={draft.coverUserId}
              onChange={(event) => update({ coverUserId: event.target.value })}
              options={covers.map((p) => ({ value: p.id, label: p.name }))}
            />
            <div className="flex flex-col gap-2">
              <span className="bb-label">
                Attachment <span className="bb-muted">(optional)</span>
              </span>
              <FileDrop
                title="Drop a medical note or other file here"
                accept={ATTACHMENT_ACCEPT}
                acceptLabel="PDF, JPG or PNG"
                maxSize={ATTACHMENT_MAX}
                browseLabel="Browse files"
                files={fileItem ? [fileItem] : []}
                onFiles={(files) => setFile(files[0] ?? null)}
                onRemove={() => setFile(null)}
              />
            </div>
          </>
        ) : null}
        {sendState.error ? (
          <Alert tone="danger" title={recording ? "Leave not recorded" : "Request not sent"}>
            {sendState.error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}
