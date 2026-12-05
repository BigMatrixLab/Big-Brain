"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ChevronRight, CloudCheck, Download, FileText, Info, Plus, Stamp } from "lucide-react";
import { formatTime } from "@big-brain/shared";
import type { DocumentFields, DocumentFieldDef, DocumentRecord, DocumentType, EntityId, Person } from "@big-brain/types";
import type { DocumentRenderData } from "@big-brain/document-templates";
import {
  Alert,
  Avatar,
  Button,
  DateField,
  DOCUMENT_KIND_LOOK,
  EmptyState,
  MoneyField,
  Note,
  Radio,
  RadioGroup,
  SearchField,
  Select,
  Stepper,
  TextArea,
  TextField,
  useToast,
  type IconTone,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { PageHeader } from "@/shell/page-header";
import { PageError, PageSkeleton, RequireLevel } from "@/shell/states";
import { ScaledDocument } from "../components/scaled-document";
import { ENTITY_LABEL, KIND_FOR_TYPE, openPrintView, verifyUrl } from "../lib/documents";
import {
  fieldError,
  fieldErrors,
  firstIncompleteStep,
  ISSUE_STEPS,
  mergePrefill,
  monthOptions,
  type IssueDraft,
} from "../lib/issue-form";

const EMPTY_DRAFT: IssueDraft = { typeId: null, entityId: null, personId: null, fields: {} };
const STEP_TITLES = ["Choose the document type", "Choose the issuing entity", "Choose the person", "Fill in the details", "Check the preview"];
const ENTITY_IDS: EntityId[] = ["solutions", "lab"];

/** HANDOFF page 22: type, entity, person, details, preview, then issue. Admin and Superadmin. */
export default function IssueDocumentPage() {
  return (
    <RequireLevel level="admin">
      <div className="bb-cq bb-docs">
        <IssueDocumentLoader />
      </div>
    </RequireLevel>
  );
}

function IssueDocumentLoader() {
  const draftId = useSearchParams().get("draft");
  const types = useResource(() => api.documents.types(), []);
  const people = useResource(() => api.people.list(), []);
  const draft = useResource(() => (draftId ? api.documents.get(draftId) : Promise.resolve(null)), [draftId]);

  const header = <PageHeader title="Issue a document" breadcrumbs={[{ label: "Document Hub", href: routes.documentHub }]} />;

  if (types.status === "loading" || people.status === "loading" || draft.status === "loading") {
    return (
      <>
        {header}
        <PageSkeleton label="Loading document types" />
      </>
    );
  }
  if (types.status === "error" || people.status === "error" || draft.status === "error") {
    const failed = types.error ?? people.error ?? draft.error;
    const retry = () => {
      types.reload();
      people.reload();
      draft.reload();
    };
    return (
      <>
        {header}
        {failed && <PageError error={failed} onRetry={retry} title={draft.error ? "Could not open this draft" : "Could not load the issue form"} />}
      </>
    );
  }
  if (types.data.length === 0) {
    return (
      <>
        {header}
        <EmptyState
          icon={FileText}
          title="No document types yet"
          headingLevel={2}
          panel
          action={
            <Link href={routes.documentHub} className="bb-btn bb-btn--secondary">
              <ArrowLeft className="bb-ico" aria-hidden />
              Back to Document Hub
            </Link>
          }
        >
          Document types and their templates appear here once a Superadmin sets them up.
        </EmptyState>
      </>
    );
  }
  if (draft.data && draft.data.status !== "draft") {
    return (
      <>
        {header}
        <Alert tone="info" title="This document is already issued">
          Issued documents are locked. To correct one, revoke it in the Document Hub and issue a new one.
        </Alert>
      </>
    );
  }

  return <IssueFlow key={draft.data?.id ?? "new"} types={types.data} people={people.data} draft={draft.data} header={header} />;
}

function draftFrom(record: DocumentRecord | null): IssueDraft {
  if (!record) return EMPTY_DRAFT;
  return { typeId: record.typeId, entityId: record.entityId, personId: record.person?.id ?? null, fields: record.fields };
}

function prefillKey(d: IssueDraft): string | null {
  return d.typeId && d.entityId && d.personId ? `${d.typeId}|${d.entityId}|${d.personId}` : null;
}

interface IssueFlowProps {
  types: DocumentType[];
  people: Person[];
  draft: DocumentRecord | null;
  header: ReactNode;
}

function IssueFlow({ types, people, draft: savedDraft, header }: IssueFlowProps) {
  const { toast } = useToast();
  const initial = draftFrom(savedDraft);
  const [form, setForm] = useState<IssueDraft>(initial);
  const [step, setStep] = useState(() => (savedDraft ? firstIncompleteStep(initial, types.find((t) => t.id === initial.typeId)) : 0));
  const [draftId, setDraftId] = useState<string | null>(savedDraft?.id ?? null);
  const [savedAt, setSavedAt] = useState<string | null>(savedDraft?.updatedAt ?? null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [issued, setIssued] = useState<DocumentRecord | null>(null);
  const [mergedKey, setMergedKey] = useState<string | null>(savedDraft ? prefillKey(initial) : null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  const type = types.find((t) => t.id === form.typeId);
  const person = people.find((p) => p.id === form.personId);
  const key = prefillKey(form);

  const prefill = useResource(
    () =>
      form.typeId && form.entityId && form.personId
        ? api.documents.prefill({ typeId: form.typeId, entityId: form.entityId, personId: form.personId })
        : Promise.resolve(null),
    [key, step === 4],
  );

  // Fill fields from the person's profile once per type, entity and person.
  useEffect(() => {
    if (!type || !key || prefill.status !== "ready" || !prefill.data || key === mergedKey) return;
    const values = prefill.data.fields;
    setForm((f) => ({ ...f, fields: mergePrefill(type, f.fields, values) }));
    setMergedKey(key);
  }, [prefill.status, prefill.data, key, mergedKey, type]);

  // Move focus to the step heading, so keyboard and screen reader users start at the top of each step.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step, issued]);

  const [saveDraft, saving] = useAction(() =>
    api.documents.saveDraft({
      id: draftId ?? undefined,
      typeId: form.typeId as NonNullable<IssueDraft["typeId"]>,
      entityId: form.entityId,
      personId: form.personId,
      fields: form.fields,
    }),
  );
  const [issue, issuing] = useAction(() =>
    api.documents.issue({
      draftId: draftId ?? undefined,
      typeId: form.typeId as NonNullable<IssueDraft["typeId"]>,
      entityId: form.entityId as EntityId,
      personId: form.personId as string,
      fields: form.fields,
    }),
  );

  const goTo = (index: number) => {
    setStepError(null);
    setStep(index);
  };

  const setField = (id: string, value: DocumentFields[string] | undefined) => {
    setStepError(null);
    setServerErrors((e) => {
      if (!(id in e)) return e;
      const { [id]: _removed, ...rest } = e;
      return rest;
    });
    setForm((f) => {
      const fields = { ...f.fields };
      if (value === undefined || value === "") delete fields[id];
      else fields[id] = value;
      return { ...f, fields };
    });
  };

  const next = () => {
    if (step === 0 && !form.typeId) return setStepError("Choose a document type to continue.");
    if (step === 1 && !form.entityId) return setStepError("Choose Company or Lab to continue.");
    if (step === 2 && !form.personId) return setStepError("Choose who the document is for.");
    if (step === 3 && type) {
      const problems = fieldErrors(type, form.fields);
      const first = type.fields.find((def) => problems[def.id]);
      if (first) {
        setShowAllErrors(true);
        setStepError("Some details need fixing. Each field says how.");
        document.getElementById(`doc-field-${first.id}`)?.focus();
        return;
      }
    }
    goTo(step + 1);
  };

  const onSaveDraft = async () => {
    if (!form.typeId) {
      setStepError("Choose a document type before saving a draft.");
      return;
    }
    const saved = await saveDraft();
    if (saved) {
      setDraftId(saved.id);
      setSavedAt(saved.updatedAt);
      toast({ title: "Draft saved", description: "Find it in the Document Hub to carry on later." });
    }
  };

  const onIssue = async () => {
    const record = await issue();
    if (record) {
      setIssued(record);
      return;
    }
  };

  // Field problems from the server send the issuer back to the details step.
  useEffect(() => {
    const details = issuing.error?.details?.fields;
    if (issuing.error?.code === "invalid_input" && details && typeof details === "object") {
      setServerErrors(details as Record<string, string>);
      setShowAllErrors(true);
      setStep(3);
    }
  }, [issuing.error]);

  const reset = () => {
    setForm(EMPTY_DRAFT);
    setDraftId(null);
    setSavedAt(null);
    setIssued(null);
    setMergedKey(null);
    setShowAllErrors(false);
    setServerErrors({});
    setStepError(null);
    setStep(0);
  };

  if (issued) {
    return (
      <>
        {header}
        <IssuedView record={issued} headingRef={headingRef} onIssueAnother={reset} />
      </>
    );
  }

  const isLast = step === ISSUE_STEPS.length - 1;
  const summary = [type?.name, form.entityId ? ENTITY_LABEL[form.entityId].name : null, person?.name].filter(Boolean).join(" · ");

  return (
    <>
      {header}
      <Stepper
        label="Steps to issue a document"
        steps={ISSUE_STEPS.map((s, i) => ({
          id: s.id,
          label: s.label,
          detail: i < step ? stepDetail(i, form, type, person) : undefined,
        }))}
        current={step}
        onStepSelect={goTo}
        className="bb-docs__steps mb-6 max-sm:[&_small]:hidden"
      />

      <section className="bb-panel bb-cut bb-docs__step flex flex-col" aria-labelledby="issue-step-title">
        <div className="flex flex-col gap-1 border-b border-separator px-4 py-4 sm:px-6">
          <h2 id="issue-step-title" ref={headingRef} tabIndex={-1} className="bb-section m-0 outline-none">
            <span className="bb-sr">
              Step {step + 1} of {ISSUE_STEPS.length}:{" "}
            </span>
            {STEP_TITLES[step]}
          </h2>
          {step > 0 && summary ? <p className="bb-muted m-0 type-meta">{summary}</p> : null}
        </div>

        <div className="px-4 py-5 sm:px-6">
          {step === 0 && (
            <TypeStep
              types={types}
              value={form.typeId}
              onChange={(typeId) => {
                const nextType = types.find((t) => t.id === typeId);
                setStepError(null);
                setMergedKey(null);
                setForm((f) => ({
                  ...f,
                  typeId: nextType?.id ?? null,
                  entityId: f.entityId && nextType?.entityIds.includes(f.entityId) ? f.entityId : null,
                  fields: Object.fromEntries(Object.entries(f.fields).filter(([id]) => nextType?.fields.some((d) => d.id === id))),
                }));
              }}
            />
          )}
          {step === 1 && type && (
            <EntityStep
              type={type}
              value={form.entityId}
              onChange={(entityId) => {
                setStepError(null);
                setForm((f) => ({ ...f, entityId }));
              }}
            />
          )}
          {step === 2 && (
            <PersonStep
              people={people}
              value={form.personId}
              onChange={(personId) => {
                setStepError(null);
                setForm((f) => ({ ...f, personId }));
              }}
            />
          )}
          {step === 3 && type && (
            <DetailsStep
              type={type}
              person={person}
              fields={form.fields}
              loading={prefill.status === "loading" && key !== mergedKey}
              showAllErrors={showAllErrors}
              serverErrors={serverErrors}
              onField={setField}
            />
          )}
          {step === 4 && type && form.entityId && person && (
            <PreviewStep
              data={{
                typeId: type.id,
                typeName: type.name,
                entityId: form.entityId,
                personName: person.name,
                fields: form.fields,
                referenceNumber: prefill.data?.nextReferenceNumber ?? null,
                issuedAt: null,
                signatory: prefill.data?.signatory ?? null,
                status: "preview",
                verifyUrl: verifyUrl(prefill.data?.nextReferenceNumber ?? null),
              }}
              loading={prefill.status === "loading"}
              error={prefill.status === "error" ? prefill.error.message : null}
              onRetry={prefill.reload}
            />
          )}

          {stepError && (
            <Alert tone="danger" title={stepError} className="mt-4" urgent>
              {null}
            </Alert>
          )}
          {issuing.error && issuing.error.code !== "invalid_input" && (
            <Alert tone="danger" title="Could not issue the document" className="mt-4">
              {issuing.error.message}
            </Alert>
          )}
          {issuing.error?.code === "invalid_input" && (
            <Alert tone="danger" title="Some details need fixing" className="mt-4">
              {issuing.error.message}
            </Alert>
          )}
          {saving.error && (
            <Alert tone="danger" title="Could not save the draft" className="mt-4">
              {saving.error.message}
            </Alert>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-separator px-4 py-4 sm:px-6">
          {step > 0 ? (
            <Button variant="secondary" icon={ArrowLeft} onClick={() => goTo(step - 1)} disabled={issuing.busy}>
              Back
            </Button>
          ) : null}
          <span className="flex-1" />
          {savedAt && draftId ? (
            <span className="bb-muted inline-flex items-center gap-1.5 type-meta" aria-live="polite">
              <CloudCheck className="bb-ico" aria-hidden />
              Draft saved {formatTime(savedAt)}
            </span>
          ) : null}
          <Button variant="secondary" onClick={onSaveDraft} busy={saving.busy} busyLabel="Saving..." disabled={issuing.busy}>
            Save draft
          </Button>
          {isLast ? (
            <Button
              variant="solid"
              icon={Stamp}
              onClick={onIssue}
              busy={issuing.busy}
              busyLabel="Issuing..."
              disabled={prefill.status !== "ready" || !prefill.data}
            >
              Issue document
            </Button>
          ) : (
            <Button variant="solid" onClick={next}>
              Continue
              <ChevronRight className="bb-ico bb-ico--end" aria-hidden />
            </Button>
          )}
        </div>
      </section>
    </>
  );
}

function stepDetail(index: number, form: IssueDraft, type: DocumentType | undefined, person: Person | undefined): string | undefined {
  if (index === 0) return type?.name;
  if (index === 1) return form.entityId ? ENTITY_LABEL[form.entityId].name : undefined;
  if (index === 2) return person?.name;
  if (index === 3) return "Filled in";
  return undefined;
}

// ---------- Steps ----------

/** Same tints as DocumentList: payslips green, certificates blue, letters amber. */
const TYPE_TONE: Partial<Record<string, IconTone>> = {
  payslip: "success",
  "experience-certificate": "role-researcher",
  "salary-certificate": "role-researcher",
  "employment-certificate": "role-researcher",
};

/** RadioGroup lays options in a column; these turn the column into a grid of choice cards. */
const CARD_GRID = "bb-docs__choices bb-docs__choices--three [&>div]:grid [&>div]:grid-cols-1 sm:[&>div]:grid-cols-2 xl:[&>div]:grid-cols-3 [&_.bb-choice]:min-w-0";

function TypeStep({ types, value, onChange }: { types: DocumentType[]; value: string | null; onChange: (id: string) => void }) {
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

function EntityStep({ type, value, onChange }: { type: DocumentType; value: EntityId | null; onChange: (id: EntityId) => void }) {
  return (
    <RadioGroup
      legend="Issuing entity"
      hint="The document uses this entity's letterhead and reference numbers."
      value={value ?? undefined}
      onValueChange={(v) => onChange(v as EntityId)}
      className="bb-docs__choices [&>div]:grid [&>div]:grid-cols-1 sm:[&>div]:grid-cols-2 [&_.bb-choice]:min-w-0"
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

function PersonStep({ people, value, onChange }: { people: Person[]; value: string | null; onChange: (id: string) => void }) {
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

function DetailsStep({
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
    <div className="bb-docs__fields grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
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

function PreviewStep({
  data,
  loading,
  error,
  onRetry,
}: {
  data: DocumentRenderData;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  if (error) {
    return <PageError error={{ code: "server_error", message: error }} onRetry={onRetry} title="Could not prepare the preview" />;
  }
  if (loading || !data.referenceNumber) return <PageSkeleton label="Preparing the preview" />;
  return (
    <div className="flex flex-col gap-4">
      <Alert tone="info" title={`Reference ${data.referenceNumber} is assigned when you issue`}>
        Issued documents are locked. To correct one later, revoke it and issue a new one. {data.personName} gets a notification
        and finds it under My documents.
      </Alert>
      <div className="mx-auto w-full max-w-[640px]">
        <ScaledDocument data={data} headingLevel={3} />
      </div>
      <Note className="text-center">The letterhead is a placeholder until the Company and Lab brand files arrive.</Note>
    </div>
  );
}

function IssuedView({
  record,
  headingRef,
  onIssueAnother,
}: {
  record: DocumentRecord;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onIssueAnother: () => void;
}) {
  const data: DocumentRenderData | null = record.entityId
    ? {
        typeId: record.typeId,
        typeName: record.typeName,
        entityId: record.entityId,
        personName: record.person?.name ?? "",
        fields: record.fields,
        referenceNumber: record.referenceNumber,
        issuedAt: record.issuedAt,
        signatory: record.signatory,
        status: "issued",
        verifyUrl: verifyUrl(record.referenceNumber),
      }
    : null;
  return (
    <div className="bb-split bb-docs__issuedgrid grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
      <section className="bb-panel bb-cut bb-empty bb-docs__issued" aria-labelledby="issued-title" role="status">
        <span className="bb-empty__icon bg-success-soft text-success" aria-hidden>
          <Stamp className="bb-ico" aria-hidden />
        </span>
        <h2 id="issued-title" ref={headingRef} tabIndex={-1} className="bb-empty__title bb-section m-0 outline-none">
          {record.typeName} issued
        </h2>
        <p className="bb-empty__text bb-muted m-0">
          Reference <span className="bb-mono text-text">{record.referenceNumber}</span>. {record.person?.name} gets a notification
          and finds it under My documents.
        </p>
        <div className="bb-empty__actions flex-wrap">
          <Button variant="solid" icon={Download} onClick={() => openPrintView(record.id)}>
            Download PDF
          </Button>
          <Button variant="secondary" icon={Plus} onClick={onIssueAnother}>
            Issue another
          </Button>
        </div>
        <p className="bb-muted m-0 type-meta">
          Download PDF opens a print-ready page. In the print dialog, choose Save as PDF.{" "}
          <Link href={routes.documentHub} className="bb-link">
            Go to the Document Hub
          </Link>
        </p>
      </section>
      {data ? <ScaledDocument data={data} headingLevel={3} /> : null}
    </div>
  );
}
