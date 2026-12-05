"use client";

import { useEffect, useState } from "react";
import { Ellipsis, FolderKanban, ReceiptText, RotateCcw, SendHorizontal } from "lucide-react";
import type { ExpenseRequest, RequestCategory } from "@big-brain/types";
import { dhakaDayKey, EXPENSE_CATEGORY_LABEL, REQUEST_CATEGORIES } from "@big-brain/shared";
import { Alert, Button, DateField, FileDrop, Modal, MoneyField, Note, SegmentedControl, Select, Skeleton, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { hasErrors, requestTarget, validateRequest, type RequestDraft, type RequestErrors } from "../lib/finance-view";
import { RECEIPT_ACCEPT, RECEIPT_MAX_BYTES, useReceiptUpload } from "./use-receipt-upload";

export interface RequestFormModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitted: (request: ExpenseRequest) => void;
}

const EMPTY: Omit<RequestDraft, "expenseDate"> = {
  purpose: "",
  amountPoisha: null,
  category: "",
  chargeTo: "project",
  projectId: "",
  projectOther: "",
  receiptName: null,
};

/**
 * "New request": purpose, amount, date, category, a project (or Other with a note) and a required receipt.
 * Validates on blur. Approved amounts go to the person's expense account, never to salary.
 */
export function RequestFormModal({ open, onClose, onSubmitted }: RequestFormModalProps) {
  const today = dhakaDayKey(Date.now());
  const [draft, setDraft] = useState<RequestDraft>({ ...EMPTY, expenseDate: today });
  const [errors, setErrors] = useState<RequestErrors>({});
  const receipt = useReceiptUpload();
  const options = useResource(() => (open ? api.finance.requestFormOptions() : Promise.resolve(null)), [open]);
  const [submit, submitState] = useAction((d: RequestDraft) => {
    if (!receipt.file || d.amountPoisha === null || !d.category) throw new Error("unreachable");
    return api.finance.submitRequest({
      purpose: d.purpose.trim(),
      amountPoisha: d.amountPoisha,
      expenseDate: d.expenseDate,
      category: d.category,
      ...requestTarget(d),
      receipt: receipt.file,
    });
  });

  useEffect(() => {
    if (!open) return;
    setDraft({ ...EMPTY, expenseDate: dhakaDayKey(Date.now()) });
    setErrors({});
    receipt.reset();
    submitState.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const projects = options.status === "ready" && options.data ? options.data.projects : [];
  const categories: readonly RequestCategory[] = options.status === "ready" && options.data ? options.data.categories : REQUEST_CATEGORIES;

  // Someone in no project can only charge Other.
  useEffect(() => {
    if (options.status === "ready" && options.data && options.data.projects.length === 0) setDraft((d) => (d.chargeTo === "other" ? d : { ...d, chargeTo: "other", projectId: "" }));
  }, [options.status, options.data]);

  // The receipt counts once it has finished uploading.
  const withReceipt = (d: RequestDraft): RequestDraft => ({ ...d, receiptName: receipt.file?.name ?? null });

  const update = (patch: Partial<RequestDraft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    const fresh = validateRequest(withReceipt(next), today);
    setErrors((current) => {
      const out: RequestErrors = {};
      for (const key of Object.keys(current) as (keyof RequestErrors)[]) if (fresh[key]) out[key] = fresh[key];
      return out;
    });
  };

  // Clear the receipt message once a file is in.
  useEffect(() => {
    if (receipt.file) setErrors((current) => (current.receipt ? { ...current, receipt: undefined } : current));
  }, [receipt.file]);

  const checkField = (field: keyof RequestErrors) => {
    setErrors((current) => ({ ...current, [field]: validateRequest(withReceipt(draft), today)[field] }));
  };

  const send = async () => {
    const all = validateRequest(withReceipt(draft), today);
    if (receipt.uploading) delete all.receipt;
    setErrors(all);
    if (hasErrors(all) || receipt.uploading) {
      const first = document.querySelector<HTMLElement>("[data-request-form] [aria-invalid='true']");
      first?.focus();
      return;
    }
    const done = await submit(draft);
    if (done) onSubmitted(done);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={ReceiptText}
      title="New expense request"
      className="bb-cardsheet w-[560px]!"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={SendHorizontal} onClick={send} busy={submitState.busy} busyLabel="Sending..." disabled={receipt.uploading}>
            Send request
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" noValidate data-request-form onSubmit={(event) => event.preventDefault()}>
        <Note size="body">A Superadmin approves it, then pays you. Approved money goes to your expense account, never to your salary.</Note>
        <TextField
          label="Purpose"
          value={draft.purpose}
          onValueChange={(purpose) => update({ purpose })}
          onBlur={() => checkField("purpose")}
          error={errors.purpose}
          placeholder="Bus fares to Sylhet field site"
          maxLength={120}
          data-autofocus
        />
        <div className="bb-finwhengrid grid grid-cols-1 gap-4 sm:grid-cols-2">
          <MoneyField
            label="Amount"
            value={draft.amountPoisha}
            onValueChange={(amountPoisha) => update({ amountPoisha })}
            onBlur={() => checkField("amountPoisha")}
            error={errors.amountPoisha}
          />
          <DateField
            label="Date spent"
            value={draft.expenseDate}
            max={today}
            today={today}
            onValueChange={(expenseDate) => update({ expenseDate })}
            onBlur={() => checkField("expenseDate")}
            error={errors.expenseDate}
          />
        </div>
        <Select
          label="Category"
          placeholder="Choose a category"
          value={draft.category}
          onChange={(event) => update({ category: event.target.value as RequestCategory | "" })}
          onBlur={() => checkField("category")}
          error={errors.category}
          options={categories.map((c) => ({ value: c, label: EXPENSE_CATEGORY_LABEL[c] }))}
        />
        <div className="flex flex-col gap-2">
          <span className="bb-label" id="request-charge-label">
            For
          </span>
          <SegmentedControl
            label="Charge to a project or Other"
            value={draft.chargeTo}
            onValueChange={(chargeTo) => update({ chargeTo })}
            options={[
              { value: "project", label: "Project", icon: FolderKanban, disabled: options.status === "ready" && projects.length === 0 },
              { value: "other", label: "Other", icon: Ellipsis },
            ]}
            className="self-start"
          />
        </div>
        {draft.chargeTo === "other" ? (
          <TextField
            label="What is it for?"
            hint="Not for a project. Say what the money is for."
            value={draft.projectOther}
            onValueChange={(projectOther) => update({ projectOther })}
            onBlur={() => checkField("projectOther")}
            error={errors.projectOther}
            placeholder="Office internet bill"
            maxLength={120}
          />
        ) : options.status === "loading" ? (
          <div aria-busy="true" aria-label="Loading your projects">
            <Skeleton shape="block" height={64} />
          </div>
        ) : options.status === "error" ? (
          <Alert
            tone="danger"
            title="Could not load your projects"
            actions={
              <Button size="sm" variant="secondary" icon={RotateCcw} onClick={options.reload}>
                Retry
              </Button>
            }
          >
            {options.error.message} You can still choose Other.
          </Alert>
        ) : (
          <Select
            label="Project"
            placeholder="Choose a project"
            value={draft.projectId}
            onChange={(event) => update({ projectId: event.target.value })}
            onBlur={() => checkField("projectId")}
            error={errors.projectId}
            options={projects.map((p) => ({ value: p.id, label: p.name }))}
          />
        )}
        <div className="flex flex-col gap-2">
          <span className="bb-label" id="request-receipt-label">
            Receipt
          </span>
          <FileDrop
            title="Drop the receipt here"
            accept={RECEIPT_ACCEPT}
            acceptLabel="PDF, JPG or PNG"
            maxSize={RECEIPT_MAX_BYTES}
            browseLabel="Browse files"
            photo
            files={receipt.item ? [receipt.item] : []}
            onFiles={receipt.onFiles}
            onRemove={receipt.remove}
            error={errors.receipt}
          />
        </div>
        {submitState.error ? (
          <Alert tone="danger" title="Request not sent">
            {submitState.error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}
