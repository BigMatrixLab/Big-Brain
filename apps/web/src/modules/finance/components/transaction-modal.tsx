"use client";

import { useEffect, useState } from "react";
import { Banknote, Pencil, ReceiptText, TrendingDown, TrendingUp } from "lucide-react";
import type { FinanceTransaction, Fund, MonthKey, TransactionDirection } from "@big-brain/types";
import { categoryOfHead, dhakaDayKey, EXPENSE_CATEGORY_LABEL } from "@big-brain/shared";
import { Alert, Button, DateField, FileDrop, Modal, MoneyField, SegmentedControl, Select, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { hasErrors, monthLabel, validateTransaction, type TransactionDraft, type TransactionErrors } from "../lib/finance-view";
import { RECEIPT_ACCEPT, RECEIPT_MAX_BYTES, useReceiptUpload } from "./use-receipt-upload";

export interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  fund: Fund;
  closedMonths: MonthKey[];
  projects: { id: string; name: string }[];
  /** Edit this transaction instead of adding one. */
  editing?: FinanceTransaction | null;
  /** Direction to start with when adding. */
  initialDirection?: TransactionDirection;
  onSaved: (transaction: FinanceTransaction, mode: "added" | "updated") => void;
}

function draftFrom(fund: Fund, editing: FinanceTransaction | null | undefined, direction: TransactionDirection, today: string): TransactionDraft {
  if (editing) {
    return {
      direction: editing.direction,
      occurredOn: editing.occurredOn,
      budgetHeadId: editing.budgetHeadId ?? "",
      description: editing.description,
      counterparty: editing.counterparty ?? "",
      amountPoisha: editing.amountPoisha,
      projectId: editing.project?.id ?? "",
      receiptRef: editing.receiptRef ?? "",
    };
  }
  return { direction, occurredOn: today, budgetHeadId: "", description: "", counterparty: "", amountPoisha: null, projectId: fund.project?.id ?? "", receiptRef: "" };
}

/** Add or edit income or an expense on a fund sheet. */
export function TransactionModal({ open, onClose, fund, closedMonths, projects, editing, initialDirection = "expense", onSaved }: TransactionModalProps) {
  const today = dhakaDayKey(Date.now());
  const [draft, setDraft] = useState<TransactionDraft>(() => draftFrom(fund, editing, initialDirection, today));
  const [errors, setErrors] = useState<TransactionErrors>({});
  const receipt = useReceiptUpload(editing?.receipt ?? null);
  const [save, saveState] = useAction((input: TransactionDraft) => {
    const body = {
      direction: input.direction,
      occurredOn: input.occurredOn,
      budgetHeadId: input.direction === "expense" ? input.budgetHeadId : null,
      description: input.description,
      counterparty: input.counterparty || null,
      amountPoisha: input.amountPoisha ?? 0,
      projectId: input.projectId || null,
      receiptRef: input.receiptRef.trim() || null,
      // A receipt that was saved earlier stays as it is: only a newly picked file (or a removal) is sent.
      receipt: receipt.file?.file || !editing?.receipt ? receipt.file : receipt.item ? undefined : null,
    };
    return editing ? api.finance.updateTransaction(editing.id, body) : api.finance.addTransaction(fund.id, body);
  });

  // Start fresh each time the modal opens.
  useEffect(() => {
    if (!open) return;
    setDraft(draftFrom(fund, editing, initialDirection, dhakaDayKey(Date.now())));
    setErrors({});
    receipt.reset(editing?.receipt ?? null);
    saveState.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, initialDirection, fund]);

  const update = (patch: Partial<TransactionDraft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    // Clear a message as soon as the field is fixed; never add new ones while typing.
    const fresh = validateTransaction(next, closedMonths, today);
    setErrors((current) => {
      const out: TransactionErrors = {};
      for (const key of Object.keys(current) as (keyof TransactionErrors)[]) if (fresh[key]) out[key] = fresh[key];
      return out;
    });
  };

  const checkField = (field: keyof TransactionErrors) => {
    const message = validateTransaction(draft, closedMonths, today)[field];
    setErrors((current) => ({ ...current, [field]: message }));
  };

  const head = fund.heads.find((h) => h.id === draft.budgetHeadId);
  const remaining = head
    ? { head: head.name, poisha: head.remainingPoisha + (editing && editing.budgetHeadId === head.id && !editing.voidedAt ? editing.amountPoisha : 0) }
    : undefined;

  const submit = async () => {
    const all = validateTransaction(draft, closedMonths, today);
    setErrors(all);
    if (hasErrors(all) || receipt.uploading) return;
    const saved = await save(draft);
    if (saved) onSaved(saved, editing ? "updated" : "added");
  };

  const income = draft.direction === "income";
  const title = editing ? `Edit ${editing.expenseNo ?? "entry"}` : income ? "Record money received" : "Add expense";
  const action = editing ? "Save changes" : income ? "Record money" : "Add expense";

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={editing ? Pencil : income ? Banknote : ReceiptText}
      title={title}
      className="bb-cardsheet w-[560px]!"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" onClick={submit} busy={saveState.busy} busyLabel="Saving..." disabled={receipt.uploading}>
            {action}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <p className="bb-muted m-0">
          {fund.name}. Months that are closed cannot take new entries.
        </p>
        {/* Tabs, like the Notifications and Expense requests tabs. */}
        <SegmentedControl<TransactionDirection>
          look="tabs"
          label="Type"
          value={draft.direction}
          onValueChange={(direction) => update({ direction })}
          options={[
            { value: "expense", label: "Expense", icon: TrendingDown },
            { value: "income", label: "Income", icon: TrendingUp },
          ]}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <MoneyField
            label="Amount"
            value={draft.amountPoisha}
            onValueChange={(amountPoisha) => update({ amountPoisha })}
            onBlur={() => checkField("amountPoisha")}
            error={errors.amountPoisha}
            remaining={!income ? remaining : undefined}
            overBudgetNote="It will show as over budget."
            data-autofocus
          />
          <DateField
            label="Date"
            value={draft.occurredOn}
            max={today}
            onValueChange={(occurredOn) => update({ occurredOn })}
            onBlur={() => checkField("occurredOn")}
            error={errors.occurredOn}
            hint={closedMonths.length ? `Closed through ${monthLabel([...closedMonths].sort().at(-1) ?? "")}.` : undefined}
            today={today}
          />
        </div>
        {!income && (
          <Select
            label="Category"
            placeholder="Choose a category"
            value={draft.budgetHeadId}
            onChange={(event) => update({ budgetHeadId: event.target.value })}
            onBlur={() => checkField("budgetHeadId")}
            error={errors.budgetHeadId}
            options={fund.heads.map((h) => {
              const sheet = EXPENSE_CATEGORY_LABEL[categoryOfHead(h.name)];
              return { value: h.id, label: sheet === h.name ? h.name : `${h.name} (${sheet})` };
            })}
          />
        )}
        <TextField
          label="Description"
          value={draft.description}
          onValueChange={(description) => update({ description })}
          onBlur={() => checkField("description")}
          error={errors.description}
          placeholder={income ? "Grant instalment 3 of 3" : "Bus fares to Sylhet field site"}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label={income ? "Received from" : "Vendor / payee"}
            optional
            value={draft.counterparty}
            onValueChange={(counterparty) => update({ counterparty })}
          />
          <Select
            label="Project"
            optional
            placeholder="No project"
            value={draft.projectId}
            onChange={(event) => update({ projectId: event.target.value })}
            options={projects.map((p) => ({ value: p.id, label: p.name }))}
          />
        </div>
        <TextField
          label="Receipt ref"
          optional
          hint="The number on a paper receipt or invoice, like RCP-2001."
          value={draft.receiptRef}
          onValueChange={(receiptRef) => update({ receiptRef })}
          maxLength={60}
        />
        <div className="flex flex-col gap-2">
          <span className="bb-label">
            Receipt or advice <span className="bb-muted font-normal">(optional)</span>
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
          />
        </div>
        {saveState.error ? (
          <Alert tone="danger" title={saveState.error.code === "conflict" ? "That month is closed" : "Could not save"}>
            {saveState.error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}
