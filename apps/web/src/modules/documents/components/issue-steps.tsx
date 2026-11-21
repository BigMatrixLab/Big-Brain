"use client";

import { useMemo, useState } from "react";
import { Info } from "lucide-react";
import type { DocumentFields, DocumentFieldDef, DocumentType, EntityId, Person } from "@big-brain/types";
import type { DocumentRenderData } from "@big-brain/document-templates";
import {
  Alert,
  Avatar,
  Button,
  DateField,
  DOCUMENT_KIND_LOOK,
  EmptyState,
  MoneyField,
  Radio,
  RadioGroup,
  SearchField,
  Select,
  TextArea,
  TextField,
  type IconTone,
} from "@big-brain/ui";
import { PageError, PageSkeleton } from "@/shell/states";
import { ENTITY_LABEL, KIND_FOR_TYPE } from "../lib/documents";
import { fieldError, monthOptions } from "../lib/issue-form";
import { ScaledDocument } from "./scaled-document";

// The steps of the issue flow (HANDOFF page 22). The flow itself is pages/issue-document-page.tsx.

const ENTITY_IDS: EntityId[] = ["solutions", "lab"];

/** Same tints as DocumentList: payslips green, certificates blue, letters amber. */
const TYPE_TONE: Partial<Record<string, IconTone>> = {
  payslip: "success",
  "experience-certificate": "role-researcher",
  "salary-certificate": "role-researcher",
  "employment-certificate": "role-researcher",
};

/** RadioGroup lays options in a column; these turn the column into a grid of choice cards. */
const CARD_GRID = "[&>div]:grid [&>div]:grid-cols-1 sm:[&>div]:grid-cols-2 xl:[&>div]:grid-cols-3 [&_.bb-choice]:min-w-0";

export function TypeStep({ types, value, onChange }: { types: DocumentType[]; value: string | null; onChange: (id: string) => void }) {
  return (
    <RadioGroup legend="Document type" value={value ?? undefined} onValueChange={onChange} className={CARD_GRID}>
      {types.map((t) => {
        const look = DOCUMENT_KIND_LOOK[KIND_FOR_TYPE[t.id]];
        return (
          <Radio
            key={t.id}
            value={t.id}
            label={t.name}
            description={t.description}
            icon={look.icon}
            tone={TYPE_TONE[KIND_FOR_TYPE[t.id]] ?? "accent"}
          />
        );
      })}
    </RadioGroup>
  );
}

export function EntityStep({ type, value, onChange }: { type: DocumentType; value: EntityId | null; onChange: (id: EntityId) => void }) {
  return (
    <RadioGroup
      legend="Issuing entity"
      hint="The document uses this entity's letterhead and reference numbers."
      value={value ?? undefined}
      onValueChange={(v) => onChange(v as EntityId)}
      className="[&>div]:grid [&>div]:grid-cols-1 sm:[&>div]:grid-cols-2 [&_.bb-choice]:min-w-0"
    >
      {ENTITY_IDS.map((id) => {
        const entity = ENTITY_LABEL[id];
        const available = type.entityIds.includes(id);
        const prefix = id === "solutions" ? "BMS" : "BML";
        return (
          <Radio
            key={id}
            value={id}
            label={entity.name}
            icon={entity.icon}
            disabled={!available}
            description={
              available
                ? `${entity.legalName}. Reference numbers start ${prefix}/${type.department}.`
                : `${entity.legalName} has no ${type.name.toLowerCase()} template yet.`
            }
          />
        );
      })}
    </RadioGroup>
  );
}

const STATUS_WORD: Record<Person["status"], string | null> = { active: null, invited: "Not joined yet", deactivated: "Deactivated" };

export function PersonStep({ people, value, onChange }: { people: Person[]; value: string | null; onChange: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [searchKey, setSearchKey] = useState(0);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...people].sort((a, b) => a.name.localeCompare(b.name));
    return q ? sorted.filter((p) => `${p.name} ${p.role.name} ${p.email}`.toLowerCase().includes(q)) : sorted;
  }, [people, query]);

  return (
    <div className="flex flex-col gap-4">
      <div className="bb-field max-w-md">
        <label className="bb-label" htmlFor="issue-person-search">
          Find a person
        </label>
        <SearchField key={searchKey} id="issue-person-search" label="Find a person" placeholder="Name, role or email" onSearch={setQuery} debounceMs={120} />
      </div>
      {shown.length === 0 ? (
        <EmptyState
          icon={Info}
          title={`No one matches "${query}"`}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setQuery("");
                setSearchKey((k) => k + 1);
              }}
            >
              Clear search
            </Button>
          }
        >
          Try a first name, a role such as Researcher, or an email address.
        </EmptyState>
      ) : (
        <RadioGroup legend="Person" value={value ?? undefined} onValueChange={onChange} className={CARD_GRID}>
          {shown.map((p) => (
            <Radio
              key={p.id}
              value={p.id}
              label={
                <span className="inline-flex items-center gap-2">
                  <Avatar name={p.name} color={p.role.color} size="sm" src={p.avatarUrl} />
                  {p.name}
                </span>
              }
              description={[p.title ?? p.role.name, p.entityIds.map((e) => ENTITY_LABEL[e].name).join(" and "), STATUS_WORD[p.status]]
                .filter(Boolean)
                .join(" · ")}
            />
          ))}
        </RadioGroup>
      )}
    </div>
  );
}

function hintFor(def: DocumentFieldDef, personName: string | undefined): string | undefined {
  if (def.prefilled) {
    const source = def.kind === "money" ? "Finance records" : `${personName ? `${personName}'s` : "the"} profile`;
    return `Filled from ${source}. Change it if needed.`;
  }
  return def.hint;
}

export function DetailsStep({
  type,
  person,
  fields,
  loading,
  showAllErrors,
  serverErrors,
  onField,
}: {
  type: DocumentType;
  person: Person | undefined;
  fields: DocumentFields;
  loading: boolean;
  showAllErrors: boolean;
  serverErrors: Record<string, string>;
  onField: (id: string, value: DocumentFields[string] | undefined) => void;
}) {
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const touch = (id: string) => setTouched((t) => (t.has(id) ? t : new Set(t).add(id)));
  const months = useMemo(() => monthOptions(), []);

  if (loading) {
    return <PageSkeleton label="Filling in from the profile" />;
  }

  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
      {type.fields.map((def) => {
        const id = `doc-field-${def.id}`;
        const value = fields[def.id];
        const check = (v: DocumentFields[string] | undefined) => fieldError(def, v);
        const shown = serverErrors[def.id] ?? (showAllErrors || touched.has(def.id) ? check(value) : undefined);
        const common = { id, label: def.label, optional: !def.required, hint: hintFor(def, person?.name) };
        if (def.kind === "money") {
          return (
            <MoneyField
              key={def.id}
              {...common}
              value={typeof value === "number" ? value : null}
              onValueChange={(poisha) => onField(def.id, poisha ?? undefined)}
              validate={(poisha) => check(poisha ?? undefined)}
              error={showAllErrors || serverErrors[def.id] ? shown : undefined}
              wordsFrom={false}
            />
          );
        }
        if (def.kind === "date") {
          return (
            <DateField
              key={def.id}
              {...common}
              value={typeof value === "string" ? value : ""}
              onValueChange={(v) => onField(def.id, v)}
              onBlur={() => touch(def.id)}
              error={shown}
              clearable={!def.required}
            />
          );
        }
        if (def.kind === "month") {
          return (
            <Select
              key={def.id}
              {...common}
              value={typeof value === "string" ? value : ""}
              placeholder="Choose a month"
              options={months}
              onChange={(event) => onField(def.id, event.target.value)}
              onBlur={() => touch(def.id)}
              error={shown}
            />
          );
        }
        if (def.kind === "longtext") {
          return (
            <TextArea
              key={def.id}
              {...common}
              className="sm:col-span-2"
              value={typeof value === "string" ? value : ""}
              onValueChange={(v) => onField(def.id, v)}
              validate={(v) => check(v)}
              error={showAllErrors || serverErrors[def.id] ? shown : undefined}
              limit={600}
              maxRows={6}
            />
          );
        }
        return (
          <TextField
            key={def.id}
            {...common}
            value={typeof value === "string" ? value : ""}
            onValueChange={(v) => onField(def.id, v)}
            validate={(v) => check(v)}
            error={showAllErrors || serverErrors[def.id] ? shown : undefined}
          />
        );
      })}
    </div>
  );
}

export function PreviewStep({
  data,
  loading,
  error,
  onRetry,
  next,
}: {
  data: DocumentRenderData;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** What happens for the person once it is issued. */
  next: string;
}) {
  if (error) {
    return <PageError error={{ code: "server_error", message: error }} onRetry={onRetry} title="Could not prepare the preview" />;
  }
  if (loading || !data.referenceNumber) return <PageSkeleton label="Preparing the preview" />;
  return (
    <div className="flex flex-col gap-4">
      <Alert tone="info" title={`Reference ${data.referenceNumber} is assigned when you issue`}>
        Issued documents are locked. To correct one later, revoke it and issue a new one. {next}
      </Alert>
      <div className="mx-auto w-full max-w-[640px]">
        <ScaledDocument data={data} headingLevel={3} />
      </div>
      <p className="bb-muted m-0 text-center type-meta">The letterhead is a placeholder until the Solutions and Lab brand files arrive.</p>
    </div>
  );
}
