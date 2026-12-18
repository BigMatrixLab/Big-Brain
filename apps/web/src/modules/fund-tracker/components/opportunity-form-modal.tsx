"use client";

import { useEffect, useMemo, useState } from "react";
import { Archive, Landmark, Pencil, UserPlus, X } from "lucide-react";
import type { FundOpportunity, FundOpportunityType, Person } from "@big-brain/types";
import { dhakaDayKey, FUND_OPPORTUNITY_TYPES, FUND_OPPORTUNITY_TYPE_LABEL } from "@big-brain/shared";
import { Alert, Avatar, Button, DateField, IconButton, Menu, Modal, MoneyField, Note, RoleName, Select, TextArea, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { CurrencyPicker } from "@/shared/forms/currency-picker";
import { useAction, useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { opportunityDraft, opportunityInput, validateOpportunity, type OpportunityDraft, type OpportunityErrors } from "../lib/tracker-view";

/** Others working on the call besides the owner: chips with a remove button, and a searchable checkbox menu. */
function AssigneesPicker({ people, ownerId, value, onChange }: { people: Person[]; ownerId: string; value: string[]; onChange: (ids: string[]) => void }) {
  const chosen = value.filter((id) => id !== ownerId);
  const byId = new Map(people.map((p) => [p.id, p]));
  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const candidates = people.filter((p) => p.id !== ownerId).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="flex flex-col gap-1.5 sm:col-span-2" role="group" aria-labelledby="opp-assignees-label">
      <span id="opp-assignees-label" className="bb-label">
        Assignees <span className="bb-muted font-normal normal-case">(optional)</span>
      </span>
      <div className="flex min-h-10 flex-wrap items-center gap-2">
        {chosen.length === 0 ? <span className="bb-muted text-[14px]">Only the owner so far</span> : null}
        {chosen.map((id) => {
          const p = byId.get(id);
          if (!p) return null;
          return (
            <span key={id} className="bb-chip inline-flex items-center gap-1.5 py-0.5 pr-1 pl-1">
              <Avatar name={p.name} color={p.role.color} src={p.avatarUrl} size="sm" />
              <RoleName name={p.name} color={p.role.color} />
              <IconButton label={`Remove ${p.name}`} icon={X} size="sm" onClick={() => toggle(id)} />
            </span>
          );
        })}
        <Menu
          label="Assign people"
          searchPlaceholder="Search people"
          emptyText="Nobody matches"
          items={candidates.map((p) => ({
            id: p.id,
            kind: "checkbox" as const,
            label: p.name,
            description: p.role.name,
            leading: <Avatar name={p.name} color={p.role.color} src={p.avatarUrl} size="sm" />,
            checked: chosen.includes(p.id),
            onSelect: () => toggle(p.id),
          }))}
          trigger={
            <Button size="sm" variant="ghost" icon={UserPlus}>
              {chosen.length ? "Change" : "Assign people"}
            </Button>
          }
        />
      </div>
    </div>
  );
}

export interface OpportunityFormModalProps {
  open: boolean;
  /** Edit this card; null adds one to Found. */
  card: FundOpportunity | null;
  onClose: () => void;
  onSaved: (card: FundOpportunity, mode: "added" | "updated") => void;
  onArchive: (card: FundOpportunity) => void;
}

/** Add call or edit a card: title, funder, type, amount, deadline, entity, link, owner, project and notes. */
export function OpportunityFormModal({ open, card, onClose, onSaved, onArchive }: OpportunityFormModalProps) {
  const { viewer } = useViewer();
  const today = dhakaDayKey(Date.now());
  const [draft, setDraft] = useState<OpportunityDraft>(() => opportunityDraft(card, viewer.id));
  const [errors, setErrors] = useState<OpportunityErrors>({});
  const options = useResource(
    () => (open ? Promise.all([api.people.list(), api.finance.requestFormOptions()]).then(([people, form]) => ({ people: people.filter((p) => p.status === "active"), projects: form.projects })) : Promise.resolve(null)),
    [open],
  );
  const [save, saveState] = useAction((d: OpportunityDraft) => (card ? api.fundTracker.update(card.id, opportunityInput(d)) : api.fundTracker.create(opportunityInput(d))));

  useEffect(() => {
    if (!open) return;
    setDraft(opportunityDraft(card, viewer.id));
    setErrors({});
    saveState.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, card]);

  const people = useMemo(() => (options.status === "ready" && options.data ? options.data.people : []), [options.status, options.data]);
  const projects = options.status === "ready" && options.data ? options.data.projects : [];

  const update = (patch: Partial<OpportunityDraft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    const fresh = validateOpportunity(next);
    setErrors((current) => {
      const out: OpportunityErrors = {};
      for (const key of Object.keys(current) as (keyof OpportunityErrors)[]) if (fresh[key]) out[key] = fresh[key];
      return out;
    });
  };
  const check = (field: keyof OpportunityErrors) => setErrors((current) => ({ ...current, [field]: validateOpportunity(draft)[field] }));

  const submit = async () => {
    const all = validateOpportunity(draft);
    setErrors(all);
    if (Object.values(all).some(Boolean)) {
      document.querySelector<HTMLElement>("[data-opportunity-form] [aria-invalid='true']")?.focus();
      return;
    }
    const saved = await save(draft);
    if (saved) onSaved(saved, card ? "updated" : "added");
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={card ? Pencil : Landmark}
      title={card ? `Edit ${card.title}` : "Add a funding call"}
      className="w-[640px]!"
      footer={
        <>
          {card && card.stage !== "approved" ? (
            <Button variant="ghost" icon={Archive} className="mr-auto" onClick={() => onArchive(card)}>
              Archive call
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" onClick={submit} busy={saveState.busy} busyLabel="Saving...">
            {card ? "Save call" : "Add call"}
          </Button>
        </>
      }
    >
      <form
        // bb-form--stacked: in Standard every label sits above its field and every well is one height, so the two columns line up.
        className="bb-form--stacked flex flex-col gap-4"
        noValidate
        data-opportunity-form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {!card ? <Note size="body">It starts in Found. Move it along the board as the application goes.</Note> : null}
        <TextField label="Title" value={draft.title} onValueChange={(title) => update({ title })} onBlur={() => check("title")} error={errors.title} placeholder="University research grant 2027" maxLength={160} data-autofocus />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label="Funder" value={draft.funder} onValueChange={(funder) => update({ funder })} onBlur={() => check("funder")} error={errors.funder} placeholder="University Grants Commission" maxLength={160} />
          <Select label="Type" value={draft.type} onChange={(e) => update({ type: e.target.value as FundOpportunityType })} options={FUND_OPPORTUNITY_TYPES.map((t) => ({ value: t, label: FUND_OPPORTUNITY_TYPE_LABEL[t] }))} />
          <MoneyField
            label="Expected amount"
            value={draft.amountPoisha}
            currency={draft.currency}
            leading={<CurrencyPicker value={draft.currency} onValueChange={(currency) => update({ currency })} label="Currency of the expected amount" />}
            onValueChange={(amountPoisha) => update({ amountPoisha })}
            onBlur={() => check("amountPoisha")}
            error={errors.amountPoisha}
          />
          <DateField label="Closing deadline" optional value={draft.closesOn} today={today} onValueChange={(closesOn) => update({ closesOn })} />
          <Select label="Entity" value={draft.entityId} onChange={(e) => update({ entityId: e.target.value as "solutions" | "lab" })} options={[{ value: "lab", label: "Lab" }, { value: "solutions", label: "Company" }]} />
          <Select label="Owner" optional placeholder="No owner" value={draft.ownerId} onChange={(e) => update({ ownerId: e.target.value })} options={people.map((p) => ({ value: p.id, label: p.name }))} />
          <AssigneesPicker people={people} ownerId={draft.ownerId} value={draft.assigneeIds} onChange={(assigneeIds) => update({ assigneeIds })} />
          <TextField label="Link to the call" optional value={draft.link} onValueChange={(link) => update({ link })} onBlur={() => check("link")} error={errors.link} placeholder="https://" maxLength={500} />
          <Select label="Project" optional placeholder="No project" value={draft.projectId} onChange={(e) => update({ projectId: e.target.value })} options={projects.map((p) => ({ value: p.id, label: p.name }))} />
        </div>
        <TextArea label="Notes" optional value={draft.notes} onValueChange={(notes) => update({ notes })} maxRows={6} placeholder="Eligibility, documents needed, who to ask" />
        {saveState.error ? (
          <Alert tone="danger" title="Could not save">
            {saveState.error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}
