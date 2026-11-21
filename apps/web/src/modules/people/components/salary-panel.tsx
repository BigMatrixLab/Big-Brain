"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Banknote, Calendar, Lock, Pencil, RotateCcw } from "lucide-react";
import type { PersonSalary } from "@big-brain/types";
import { dhakaDayKey, formatDateTime, formatTaka } from "@big-brain/shared";
import { Alert, Button, EmptyState, LoadingRegion, Modal, MoneyField, Panel, Select, SkeletonText, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { monthLabel } from "@/modules/finance/lib/finance-view";
import { shiftMonth } from "@/modules/finance/lib/payroll-view";

/** Months a new salary can start: two back to twelve ahead of this month. */
function monthOptions(current: string): { value: string; label: string }[] {
  return Array.from({ length: 15 }, (_, i) => shiftMonth(current, i - 2)).map((m) => ({ value: m, label: monthLabel(m) }));
}

/**
 * The person's fixed monthly salary on their profile (finance v2 plan, section 4). Superadmins only:
 * the page hides it from others and the API refuses them. Opening it is audited.
 */
export function SalaryPanel({ personId, personName }: { personId: string; personName: string }) {
  const salary = useResource(() => api.payroll.personSalary(personId), [personId]);
  const [editing, setEditing] = useState(false);
  const data = salary.status === "ready" ? salary.data : null;
  const first = personName.split(" ")[0] ?? personName;

  return (
    <Panel
      title="Salary"
      icon={Banknote}
      meta={data?.current ? `From ${monthLabel(data.current.effectiveFrom)}` : undefined}
      actions={
        salary.status === "ready" ? (
          <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>
            {data?.history.length ? "Change salary" : "Set salary"}
          </Button>
        ) : undefined
      }
    >
      {salary.status === "loading" ? (
        <LoadingRegion label="Loading salary" className="py-2">
          <SkeletonText lines={["50%", "80%", "70%"]} />
        </LoadingRegion>
      ) : salary.status === "error" ? (
        <Alert
          tone="danger"
          title="Could not load the salary"
          actions={
            <Button size="sm" variant="secondary" icon={RotateCcw} onClick={salary.reload}>
              Retry
            </Button>
          }
        >
          {salary.error.message}
        </Alert>
      ) : data && data.history.length === 0 ? (
        <EmptyState icon={Banknote} title="No salary set" headingLevel={4}>
          Set {first}&apos;s fixed monthly salary so payroll can pay it.
        </EmptyState>
      ) : data ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <span className="bb-label">Monthly salary now</span>
            <span className="bb-mono text-text type-ui font-semibold tabular-nums">{data.current ? formatTaka(data.current.monthlyPoisha) : "Starts later"}</span>
          </div>
          <ul className="m-0 flex list-none flex-col p-0" aria-label="Salary history">
            {data.history.map((h) => (
              <li key={h.id} className="flex items-baseline justify-between gap-3 border-b border-separator py-2 last:border-b-0">
                <span className="flex flex-col">
                  <span className="text-text">From {monthLabel(h.effectiveFrom)}</span>
                  <span className="bb-muted type-meta">{h.setBy && h.setAt ? `Set by ${h.setBy.name}, ${formatDateTime(h.setAt)}` : "Set before payroll"}</span>
                </span>
                <span className="bb-mono tabular-nums text-text">{formatTaka(h.monthlyPoisha)}</span>
              </li>
            ))}
          </ul>
          <p className="bb-muted type-meta m-0 flex items-center gap-1.5">
            <Lock className="bb-ico" aria-hidden />
            Private. Paid through{" "}
            <Link className="bb-link" href={routes.payroll()}>
              Payroll
            </Link>
          </p>
        </div>
      ) : null}
      <SalaryModal
        open={editing}
        personId={personId}
        personName={personName}
        current={data}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          salary.reload();
        }}
      />
    </Panel>
  );
}

function SalaryModal({ open, personId, personName, current, onClose, onSaved }: { open: boolean; personId: string; personName: string; current: PersonSalary | null; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const thisMonth = dhakaDayKey(Date.now()).slice(0, 7);
  const [amount, setAmount] = useState<number | null>(null);
  const [from, setFrom] = useState(shiftMonth(thisMonth, 1));
  const [error, setError] = useState<string | undefined>();
  const [save, saveState] = useAction(() => api.payroll.setSalary(personId, { monthlyPoisha: amount ?? 0, effectiveFrom: from }));

  useEffect(() => {
    if (!open) return;
    setAmount(current?.current?.monthlyPoisha ?? null);
    setFrom(shiftMonth(thisMonth, 1));
    setError(undefined);
    saveState.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async () => {
    if (!amount || amount <= 0) {
      setError("Enter the monthly salary in taka, above zero.");
      return;
    }
    const done = await save();
    if (done) {
      toast({ title: "Salary saved", description: `${personName}'s salary applies from ${monthLabel(from)}.` });
      onSaved();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={Banknote}
      title={`Set ${personName}'s salary`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={Banknote} onClick={submit} busy={saveState.busy} busyLabel="Saving...">
            Save salary
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <MoneyField
          label="Monthly salary"
          value={amount}
          onValueChange={(v) => {
            setAmount(v);
            if (v && v > 0) setError(undefined);
          }}
          onBlur={() => setError(amount && amount > 0 ? undefined : "Enter the monthly salary in taka, above zero.")}
          error={error}
          required
        />
        <Select label="Applies from" icon={Calendar} value={from} onChange={(e) => setFrom(e.target.value)} options={monthOptions(thisMonth)} hint="From the first day of that month. Earlier months keep the salary they had." />
        {saveState.error ? (
          <Alert tone="danger" title={saveState.error.code === "conflict" ? "Not saved" : "Could not save the salary"}>
            {saveState.error.message}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
