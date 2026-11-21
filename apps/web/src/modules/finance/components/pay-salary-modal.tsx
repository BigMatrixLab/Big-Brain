"use client";

import { useEffect, useState } from "react";
import { Banknote, Landmark, Pencil, Wallet } from "lucide-react";
import type { MonthKey, PayrollBulkResult, PayrollFundOption, PayrollRow, SalaryPaymentMethod } from "@big-brain/types";
import { dhakaDayKey, formatTaka, PAYROLL_PAY_CHUNK } from "@big-brain/shared";
import { Alert, Button, DateField, Modal, Select, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { monthLabel } from "../lib/finance-view";
import { chunk, defaultFundId, fundOptionLabel, mergeResults, METHOD_OPTIONS } from "../lib/payroll-view";

/** Fund choice in bulk: each person's RA grant when they have one, otherwise no fund. */
const SUGGESTED = "__suggested";

export interface PaySalaryModalProps {
  /** People to mark paid; null closes the modal. One row is a single Mark paid. */
  rows: PayrollRow[] | null;
  month: MonthKey;
  funds: PayrollFundOption[];
  onClose: () => void;
  onDone: (result: PayrollBulkResult) => void;
}

/** Mark paid for one person or a selection: date, method, note and the fund the salary is charged to. */
export function PaySalaryModal({ rows, month, funds, onClose, onDone }: PaySalaryModalProps) {
  const open = rows !== null && rows.length > 0;
  const single = rows?.length === 1 ? rows[0] : undefined;
  const today = dhakaDayKey(Date.now());
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState<SalaryPaymentMethod>("bank_transfer");
  const [note, setNote] = useState("");
  const [fundId, setFundId] = useState("");
  const [dateError, setDateError] = useState<string | undefined>();

  useEffect(() => {
    if (!open) return;
    setPaidOn(today);
    setMethod("bank_transfer");
    setNote("");
    setFundId(single ? defaultFundId(single, funds) : SUGGESTED);
    setDateError(undefined);
    runState.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, single?.person.id]);

  const [run, runState] = useAction(async (): Promise<PayrollBulkResult> => {
    const list = rows ?? [];
    const base = { month, paidOn, method, note: note.trim() || null };
    if (single) {
      await api.payroll.pay(single.person.id, { ...base, fundId: fundId || null });
      return { done: [single.person.id], skipped: [] };
    }
    const results: PayrollBulkResult[] = [];
    for (const part of chunk(list, PAYROLL_PAY_CHUNK)) {
      const items = part.map((r) => ({ userId: r.person.id, fundId: fundId === SUGGESTED ? defaultFundId(r, funds) || null : fundId || null }));
      results.push(await api.payroll.payMany({ ...base, items }));
    }
    return mergeResults(results);
  });

  const total = (rows ?? []).reduce((n, r) => n + (r.monthlyPoisha ?? 0), 0);
  const picked = funds.find((f) => f.fundId === fundId);

  const confirm = async () => {
    if (!paidOn) {
      setDateError("Pick the day the salary was paid.");
      return;
    }
    if (paidOn > today) {
      setDateError("The payment date cannot be in the future. Pick today or earlier.");
      return;
    }
    const result = await run();
    if (result) onDone(result);
  };

  const fundOptions = [
    ...(single ? [] : [{ value: SUGGESTED, label: "Each person's RA grant, when they have one" }]),
    { value: "", label: "No fund: record the payment only" },
    ...funds.map((f) => ({ value: f.fundId, label: fundOptionLabel(f) })),
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={Banknote}
      iconTone="success"
      title={single ? `Mark ${single.person.name} paid?` : `Mark ${rows?.length ?? 0} people paid?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={Banknote} onClick={confirm} busy={runState.busy} busyLabel="Recording...">
            {single ? "Mark paid" : "Mark selected paid"}
          </Button>
        </>
      }
    >
      {open ? (
        <div className="flex flex-col gap-4">
          <p className="m-0">
            {monthLabel(month)} salary, {formatTaka(total)} in all{single ? "" : ` for ${rows?.length} people`}. People already paid or without a salary are skipped.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <DateField
              label="Paid on"
              value={paidOn}
              max={today}
              onValueChange={(v) => {
                setPaidOn(v);
                if (v) setDateError(undefined);
              }}
              onBlur={() => setDateError(paidOn ? undefined : "Pick the day the salary was paid.")}
              error={dateError}
              required
            />
            <Select label="Method" icon={Wallet} value={method} onChange={(e) => setMethod(e.target.value as SalaryPaymentMethod)} options={METHOD_OPTIONS} />
          </div>
          <Select
            label="Paid from"
            icon={Landmark}
            value={fundId}
            onChange={(e) => setFundId(e.target.value)}
            options={fundOptions}
            hint={
              picked
                ? `Records an approved expense under ${picked.budgetHeadName} in ${picked.fundName}, with the person as payee.`
                : fundId === SUGGESTED
                  ? "RAs on a grant are charged to its RA salary line; everyone else gets no fund expense."
                  : "Optional. Pick a fund to charge the salary to its RA salary or Salary category."
            }
          />
          <TextField label="Note" icon={Pencil} value={note} onValueChange={setNote} maxLength={300} hint="Optional, for example the bank reference. The person sees it on My salary." />
          {runState.error ? (
            <Alert tone="danger" title={runState.error.code === "conflict" ? "Not paid" : "Could not record the payment"}>
              {runState.error.message}
            </Alert>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
