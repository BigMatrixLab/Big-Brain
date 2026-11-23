"use client";

import { useEffect, useMemo, useState } from "react";
import { Landmark, Pencil, Plus, X } from "lucide-react";
import type { EntityId, Fund, FundType } from "@big-brain/types";
import { categoryOfHead, dhakaDayKey, EXPENSE_CATEGORY_LABEL, formatTaka } from "@big-brain/shared";
import { Alert, Button, DateField, IconButton, Modal, MoneyField, Select, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { hasErrors } from "../lib/finance-view";
import { fundDraft, fundInputFrom, OUTSIDE_PI, raSalaryBudget, suggestCode, validateFund, type FundDraft, type FundErrors } from "../lib/fund-view";

export interface FundFormModalProps {
  open: boolean;
  /** Edit this fund; null adds a new one. */
  fund: Fund | null;
  onClose: () => void;
  onSaved: (fund: Fund, mode: "added" | "updated") => void;
}

const MAX_RAS = 6;

/**
 * New grant or Edit details: the finance sheet's header (project title, PI, assigned RAs, duration,
 * award id, total award) and a budget per category.
 */
export function FundFormModal({ open, fund, onClose, onSaved }: FundFormModalProps) {
  const today = dhakaDayKey(Date.now());
  const [draft, setDraft] = useState<FundDraft>(() => fundDraft(fund, today));
  const [errors, setErrors] = useState<FundErrors>({});
  const [codeTouched, setCodeTouched] = useState(false);
  const options = useResource(
    () => (open ? Promise.all([api.people.list(), api.finance.requestFormOptions()]).then(([people, form]) => ({ people: people.filter((p) => p.status === "active"), projects: form.projects })) : Promise.resolve(null)),
    [open],
  );
  const [save, saveState] = useAction((d: FundDraft) => (fund ? api.finance.updateFund(fund.id, fundInputFrom(d)) : api.finance.createFund(fundInputFrom(d))));

  useEffect(() => {
    if (!open) return;
    setDraft(fundDraft(fund, dhakaDayKey(Date.now())));
    setErrors({});
    setCodeTouched(Boolean(fund?.code));
    saveState.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fund]);

  const people = useMemo(() => (options.status === "ready" && options.data ? options.data.people : []), [options.status, options.data]);
  const projects = options.status === "ready" && options.data ? options.data.projects : [];
  const personOptions = people.map((p) => ({ value: p.id, label: `${p.name}, ${p.title ?? p.role.name}` }));
  const salaryBudget = raSalaryBudget(draft);

  const update = (patch: Partial<FundDraft>) => {
    const next = { ...draft, ...patch };
    // Suggest a code from the title until someone types one.
    if (patch.name !== undefined && !codeTouched && !fund) next.code = suggestCode(patch.name);
    setDraft(next);
    const fresh = validateFund(next);
    setErrors((current) => {
      const out: FundErrors = {};
      for (const key of Object.keys(current) as (keyof FundErrors)[]) if (fresh[key]) out[key] = fresh[key];
      return out;
    });
  };
  const check = (field: keyof FundErrors) => setErrors((current) => ({ ...current, [field]: validateFund(draft)[field] }));

  const submit = async () => {
    const all = validateFund(draft);
    setErrors(all);
    if (hasErrors(all)) {
      document.querySelector<HTMLElement>("[data-fund-form] [aria-invalid='true']")?.focus();
      return;
    }
    const saved = await save(draft);
    if (saved) onSaved(saved, fund ? "updated" : "added");
  };

  // Choosing another person for a row carries that row's salary over to them.
  const setAssistant = (index: number, id: string) => {
    const before = draft.assistantIds[index] ?? "";
    const { [before]: salary = null, ...rest } = draft.assistantSalaries;
    update({ assistantIds: draft.assistantIds.map((a, i) => (i === index ? id : a)), assistantSalaries: id ? { ...rest, [id]: salary } : rest });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={fund ? Pencil : Landmark}
      title={fund ? `Edit ${fund.name}` : "New grant"}
      className="w-[720px]!"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" onClick={submit} busy={saveState.busy} busyLabel="Saving...">
            {fund ? "Save details" : "Add grant"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        noValidate
        data-fund-form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <fieldset className="m-0 flex flex-col gap-4 border-0 p-0">
          <legend className="bb-label mb-2">Project</legend>
          <TextField label="Project title" value={draft.name} onValueChange={(name) => update({ name })} onBlur={() => check("name")} error={errors.name} placeholder="HealthTech remote patient monitoring" maxLength={120} data-autofocus />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select label="Linked project" optional placeholder="No project" value={draft.projectId} onChange={(e) => update({ projectId: e.target.value })} options={projects.map((p) => ({ value: p.id, label: p.name }))} />
            <Select
              label="Principal investigator (PI)"
              optional
              placeholder="No PI yet"
              value={draft.pi}
              onChange={(e) => update({ pi: e.target.value })}
              options={[...personOptions, { value: OUTSIDE_PI, label: "Someone outside Big Brain" }]}
            />
          </div>
          {draft.pi === OUTSIDE_PI ? <TextField label="PI name" value={draft.piName} onValueChange={(piName) => update({ piName })} onBlur={() => check("piName")} error={errors.piName} placeholder="Dr Farhana Akter" maxLength={120} /> : null}
          <div className="flex flex-col gap-2">
            <span className="bb-label">Assigned RAs</span>
            {draft.assistantIds.length > 0 ? <p className="bb-muted type-meta m-0">Each RA has their own monthly salary from this fund. Leave it blank if it is not set yet.</p> : null}
            {draft.assistantIds.map((id, i) => (
              <div key={i} className="flex flex-col gap-2 sm:flex-row sm:items-start">
                <Select className="min-w-0 flex-1" label={`Assigned RA ${i + 1}`} placeholder="Choose a person" value={id} onChange={(e) => setAssistant(i, e.target.value)} options={personOptions.filter((o) => o.value === id || !draft.assistantIds.includes(o.value))} />
                <div className="flex items-start gap-2">
                  <MoneyField
                    className="w-full sm:w-56"
                    label={`Monthly salary, RA ${i + 1}`}
                    optional
                    disabled={!id}
                    value={id ? (draft.assistantSalaries[id] ?? null) : null}
                    onValueChange={(salary) => update({ assistantSalaries: { ...draft.assistantSalaries, [id]: salary } })}
                  />
                  {/* Centred on the inputs (label 16px + 6px gap above, input 34px tall, button 32px). */}
                  <IconButton className="mt-[23px] flex-none" label={`Remove assigned RA ${i + 1}`} tooltip="Remove" icon={X} onClick={() => update({ assistantIds: draft.assistantIds.filter((_, j) => j !== i) })} />
                </div>
              </div>
            ))}
            {draft.assistantIds.length < MAX_RAS ? (
              <Button variant="ghost" size="sm" icon={Plus} className="self-start" onClick={() => update({ assistantIds: [...draft.assistantIds, ""] })}>
                Add an RA
              </Button>
            ) : null}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <DateField label="Starts on" value={draft.startsOn} today={today} onValueChange={(startsOn) => update({ startsOn })} onBlur={() => check("startsOn")} error={errors.startsOn} />
            <DateField label="Ends on" value={draft.endsOn} today={today} onValueChange={(endsOn) => update({ endsOn })} onBlur={() => check("endsOn")} error={errors.endsOn} />
          </div>
        </fieldset>

        <fieldset className="m-0 flex flex-col gap-4 border-0 p-0">
          <legend className="bb-label mb-2">Award</legend>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <MoneyField label="Total award amount" value={draft.totalPoisha} onValueChange={(totalPoisha) => update({ totalPoisha })} onBlur={() => check("totalPoisha")} error={errors.totalPoisha} />
            <TextField label="Funder or source" value={draft.source} onValueChange={(source) => update({ source })} onBlur={() => check("source")} error={errors.source} placeholder="National Institutes of Health" maxLength={200} />
            <TextField label="Grant award ID" optional value={draft.awardId} onValueChange={(awardId) => update({ awardId })} placeholder="NIH-R01-HT-2026" maxLength={80} />
            <TextField
              label="Fund code"
              optional
              hint="Expense IDs start with it: HT gives EXP-HT-001."
              value={draft.code}
              onValueChange={(code) => {
                setCodeTouched(true);
                update({ code: code.toUpperCase() });
              }}
              onBlur={() => check("code")}
              error={errors.code}
              maxLength={8}
            />
            <Select label="Kind" value={draft.type} onChange={(e) => update({ type: e.target.value as FundType })} options={[{ value: "grant", label: "Grant" }, { value: "investment", label: "Investment" }, { value: "client", label: "Client payment" }, { value: "internal", label: "Internal" }]} />
            <Select label="Entity" value={draft.entityId} onChange={(e) => update({ entityId: e.target.value as EntityId })} options={[{ value: "lab", label: "Lab" }, { value: "solutions", label: "Company" }]} />
            {fund ? <Select label="Project status" value={draft.status} onChange={(e) => update({ status: e.target.value as "active" | "closed" })} options={[{ value: "active", label: "Active" }, { value: "closed", label: "Closed" }]} /> : null}
          </div>
        </fieldset>

        <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
          <legend className="bb-label mb-2">Budget per category</legend>
          <p className="bb-muted type-meta m-0">Optional. Leave a new category blank to skip it.</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {draft.heads.map((h, i) =>
              // The salary budget follows the RAs' own salaries once any is set, so it is shown, not typed.
              salaryBudget && categoryOfHead(h.name) === "salary" ? (
                <div key={h.id ?? h.name} className="flex flex-col gap-1.5">
                  <span className="bb-label">{h.name}</span>
                  <span className="bb-mono flex min-h-[34px] items-center text-text">{formatTaka(salaryBudget.totalPoisha)}</span>
                  <span className="bb-muted type-meta">
                    From the RA salaries: {formatTaka(salaryBudget.monthlyPoisha)} a month × {salaryBudget.months} {salaryBudget.months === 1 ? "month" : "months"}
                  </span>
                </div>
              ) : (
              <MoneyField
                key={h.id ?? h.name}
                label={categoryOfHead(h.name) === "other" || EXPENSE_CATEGORY_LABEL[categoryOfHead(h.name)] === h.name ? h.name : `${h.name} (${EXPENSE_CATEGORY_LABEL[categoryOfHead(h.name)]})`}
                optional={!h.id}
                value={h.allocatedPoisha}
                onValueChange={(allocatedPoisha) => update({ heads: draft.heads.map((x, j) => (j === i ? { ...x, allocatedPoisha } : x)) })}
              />
              ),
            )}
          </div>
        </fieldset>

        {options.status === "error" ? (
          <Alert tone="attention" title="Could not load people and projects">
            {options.error.message} You can still save the other details.
          </Alert>
        ) : null}
        {saveState.error ? (
          <Alert tone="danger" title={saveState.error.code === "conflict" ? "That fund code is taken" : "Could not save"}>
            {saveState.error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}
