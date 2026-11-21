"use client";

import { useEffect, useState } from "react";
import { Building2, FlaskConical, Landmark, Pencil } from "lucide-react";
import type { Fund, FundStatus, FundType } from "@big-brain/types";
import { LAB_GRANT_CATEGORIES } from "@big-brain/shared";
import { Alert, Button, DateField, Modal, MoneyField, SegmentedControl, Select, TextField, ToggleChip } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import {
  draftFromFund,
  emptyFundDraft,
  FUND_STATUS_LABEL,
  FUND_TAGS,
  FUND_TYPE_LABEL,
  TAG_LABEL,
  toFundInput,
  validateFundDraft,
  type FundDraft,
  type FundErrors,
} from "../lib/fund-view";

export interface FundFormModalProps {
  open: boolean;
  onClose: () => void;
  /** Edit this fund instead of creating one. */
  editing?: Fund | null;
  onSaved: (fund: Fund, mode: "created" | "saved") => void;
}

const TAG_ICON = { lab_grant: FlaskConical, company_fund: Building2 } as const;

/** New fund and Edit fund (Superadmin). The API checks the same rules. */
export function FundFormModal({ open, onClose, editing, onSaved }: FundFormModalProps) {
  const [draft, setDraft] = useState<FundDraft>(emptyFundDraft);
  const [errors, setErrors] = useState<FundErrors>({});
  const people = useResource(() => (open ? api.people.list() : Promise.resolve([])), [open]);
  const projects = useResource(() => (open ? api.finance.requestFormOptions().then((o) => o.projects) : Promise.resolve([])), [open]);
  const [save, saveState] = useAction((d: FundDraft) => (editing ? api.finance.updateFund(editing.id, toFundInput(d)) : api.finance.createFund(toFundInput(d))));

  useEffect(() => {
    if (!open) return;
    setDraft(editing ? draftFromFund(editing) : emptyFundDraft());
    setErrors({});
    saveState.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  const update = (patch: Partial<FundDraft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    // Clear a message as soon as the field is fixed; never add new ones while typing.
    const fresh = validateFundDraft(next);
    setErrors((current) => {
      const out: FundErrors = {};
      for (const key of Object.keys(current) as (keyof FundErrors)[]) if (fresh[key]) out[key] = fresh[key];
      return out;
    });
  };
  const check = (field: keyof FundErrors) => setErrors((current) => ({ ...current, [field]: validateFundDraft(draft)[field] }));

  const submit = async () => {
    const all = validateFundDraft(draft);
    setErrors(all);
    if (Object.values(all).some(Boolean)) return;
    const saved = await save(draft);
    if (saved) onSaved(saved, editing ? "saved" : "created");
  };

  const active = people.status === "ready" ? people.data.filter((p) => p.status === "active").sort((a, b) => a.name.localeCompare(b.name)) : [];
  const grant = draft.tags.includes("lab_grant");
  const projectOptions = projects.status === "ready" ? projects.data.map((p) => ({ value: p.id, label: p.name })) : [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={editing ? Pencil : Landmark}
      title={editing ? "Edit fund" : "New fund"}
      className="w-[680px]!"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" onClick={submit} busy={saveState.busy} busyLabel="Saving...">
            {editing ? "Save fund" : "Create fund"}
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
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_10rem]">
          <TextField label="Project title" value={draft.name} onValueChange={(name) => update({ name })} onBlur={() => check("name")} error={errors.name} placeholder="HealthTech - Remote Patient Monitoring" data-autofocus />
          <TextField
            label="Fund code"
            value={draft.code}
            onValueChange={(code) => update({ code: code.toUpperCase() })}
            onBlur={() => check("code")}
            error={errors.code}
            placeholder="HT"
            hint="Expense IDs read EXP-HT-001."
            maxLength={8}
          />
        </div>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="bb-label mb-2 p-0">Tags</legend>
          <span className="flex flex-wrap gap-2">
            {FUND_TAGS.map((tag) => (
              <ToggleChip
                key={tag}
                label={TAG_LABEL[tag]}
                icon={TAG_ICON[tag]}
                selected={draft.tags.includes(tag)}
                onSelectedChange={(on) => update({ tags: on ? [...draft.tags, tag] : draft.tags.filter((t) => t !== tag) })}
              />
            ))}
          </span>
          {errors.tags ? <span className="type-meta text-danger">{errors.tags}</span> : <span className="bb-muted type-meta">A fund can carry both. Company funds hide the PI, RAs and award ID.</span>}
        </fieldset>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SegmentedControl<"lab" | "solutions">
            label="Entity"
            value={draft.entityId}
            onValueChange={(entityId) => update({ entityId })}
            options={[
              { value: "lab", label: "Lab" },
              { value: "solutions", label: "Solutions" },
            ]}
          />
          <Select label="Kind of money" value={draft.type} onChange={(e) => update({ type: e.target.value as FundType })} options={(Object.keys(FUND_TYPE_LABEL) as FundType[]).map((t) => ({ value: t, label: FUND_TYPE_LABEL[t] }))} />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label="Funder or source" value={draft.source} onValueChange={(source) => update({ source })} onBlur={() => check("source")} error={errors.source} placeholder="NIH research grant" />
          <MoneyField label="Total award amount" value={draft.totalPoisha} onValueChange={(totalPoisha) => update({ totalPoisha })} onBlur={() => check("totalPoisha")} error={errors.totalPoisha} />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DateField label="Start date" value={draft.startsOn} onValueChange={(startsOn) => update({ startsOn })} onBlur={() => check("startsOn")} error={errors.startsOn} />
          <DateField label="End date" value={draft.endsOn} min={draft.startsOn || undefined} onValueChange={(endsOn) => update({ endsOn })} onBlur={() => check("endsOn")} error={errors.endsOn} />
        </div>
        <SegmentedControl<FundStatus>
          label="Status"
          value={draft.status}
          onValueChange={(status) => update({ status })}
          options={(Object.keys(FUND_STATUS_LABEL) as FundStatus[]).map((s) => ({ value: s, label: FUND_STATUS_LABEL[s] }))}
        />
        <p className="bb-muted type-meta -mt-2 m-0">Planned and Active follow the dates; Closed stays closed.</p>
        <Select label="Linked project" optional placeholder="No project" value={draft.projectId} onChange={(e) => update({ projectId: e.target.value })} options={projectOptions} />
        {grant ? (
          <>
            <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-[auto_1fr]">
              <SegmentedControl<"person" | "outside">
                label="Principal investigator"
                value={draft.piMode}
                onValueChange={(piMode) => update({ piMode })}
                options={[
                  { value: "person", label: "In Big Brain" },
                  { value: "outside", label: "Outside PI" },
                ]}
              />
              {draft.piMode === "person" ? (
                <Select label="Principal investigator (PI)" optional placeholder="Choose a person" value={draft.piUserId} onChange={(e) => update({ piUserId: e.target.value })} options={active.map((p) => ({ value: p.id, label: p.name }))} />
              ) : (
                <TextField label="Principal investigator (PI)" optional value={draft.piName} onValueChange={(piName) => update({ piName })} placeholder="Dr Sarah Jenkins" />
              )}
            </div>
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="bb-label mb-2 p-0">
                Assigned RAs <span className="bb-muted font-normal">(optional)</span>
              </legend>
              <span className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                {active.map((p) => (
                  <ToggleChip
                    key={p.id}
                    label={p.name}
                    selected={draft.raIds.includes(p.id)}
                    onSelectedChange={(on) => update({ raIds: on ? [...draft.raIds, p.id] : draft.raIds.filter((id) => id !== p.id) })}
                  />
                ))}
              </span>
              <span className="bb-muted type-meta">Their names fill the payee on RA salary expenses.</span>
            </fieldset>
            <TextField label="Grant award ID" optional value={draft.awardId} onValueChange={(awardId) => update({ awardId })} placeholder="NIH-R01-HT-2026" />
          </>
        ) : null}
        {!editing && grant ? <p className="bb-muted type-meta m-0">Starts with the categories {LAB_GRANT_CATEGORIES.join(", ")}. Change them on the fund page.</p> : null}
        {saveState.error ? (
          <Alert tone="danger" title={saveState.error.code === "conflict" ? "That code is taken" : "Could not save the fund"}>
            {saveState.error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}
