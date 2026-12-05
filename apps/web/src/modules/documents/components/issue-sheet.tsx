"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, CloudCheck, Download, FileText, Plus, Stamp, TriangleAlert } from "lucide-react";
import { formatTime } from "@big-brain/shared";
import type { DocumentFields, DocumentFieldDef, DocumentRecord, DocumentType, EntityId, Person } from "@big-brain/types";
import type { DocumentRenderData } from "@big-brain/document-templates";
import {
  Alert,
  Button,
  DateField,
  EmptyState,
  LoadingRegion,
  MoneyField,
  Note,
  Radio,
  RadioGroup,
  Select,
  Skeleton,
  SkeletonText,
  Stepper,
  TextArea,
  TextField,
  useToast,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { Sheet } from "@/shell/sheet";
import { PageError, PageSkeleton } from "@/shell/states";
import { ENTITY_LABEL, openPrintView, verifyUrl } from "../lib/documents";
import { fieldError, fieldErrors, firstIncompleteStep, ISSUE_STEPS, mergePrefill, monthOptions, type IssueDraft } from "../lib/issue-form";
import { ScaledDocument } from "./scaled-document";

const EMPTY_DRAFT: IssueDraft = { typeId: null, entityId: null, personId: null, fields: {} };
const STEP_TITLES = ["What and for whom", "Fill in the details", "Check the preview"];
const ENTITY_IDS: EntityId[] = ["solutions", "lab"];

export interface IssueSheetProps {
  open: boolean;
  /** Continue this draft; leave out for a new document. */
  draftId?: string | null;
  /** Chooses the person up front, as when issuing from their profile. */
  personId?: string | null;
  onClose: () => void;
  /** After issuing: open the new document (the Hub shows its sheet). */
  onOpenIssued?: (record: DocumentRecord) => void;
  /** A draft was saved or a document issued: lists can refresh. */
  onChanged?: () => void;
}

/**
 * Issue a document in a wide side sheet (HANDOFF page 22, in 3 steps): type, entity and person on one
 * screen, the details, then the preview and Issue. Admin and Superadmin; the Hub only opens it for them.
 */
export function IssueSheet({ open, draftId = null, personId = null, onClose, onOpenIssued, onChanged }: IssueSheetProps) {
  const [dirty, setDirty] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const close = () => {
    if (dirty) setConfirming(true);
    else onClose();
  };
  const leave = () => {
    setConfirming(false);
    setDirty(false);
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title={draftId ? "Continue draft" : "Issue a document"} className="md:max-w-[780px]! sm:max-w-[640px]">
      {open ? (
        <IssueLoader
          key={draftId ?? "new"}
          draftId={draftId}
          personId={personId}
          onDirty={setDirty}
          confirming={confirming}
          onKeepEditing={() => setConfirming(false)}
          onLeave={leave}
          onOpenIssued={onOpenIssued}
          onChanged={onChanged}
        />
      ) : null}
    </Sheet>
  );
}

interface LoaderProps {
  draftId: string | null;
  personId: string | null;
  onDirty: (dirty: boolean) => void;
  confirming: boolean;
  onKeepEditing: () => void;
  onLeave: () => void;
  onOpenIssued?: (record: DocumentRecord) => void;
  onChanged?: () => void;
}

function IssueLoader(props: LoaderProps) {
  const { draftId } = props;
  const types = useResource(() => api.documents.types(), []);
  const people = useResource(() => api.people.list(), []);
  const draft = useResource(() => (draftId ? api.documents.get(draftId) : Promise.resolve(null)), [draftId]);

  if (types.status === "loading" || people.status === "loading" || draft.status === "loading") {
    return (
      <LoadingRegion label="Loading document types" className="flex flex-col gap-4 p-4">
        <SkeletonText lines={["50%", "70%"]} />
        <Skeleton shape="block" height={220} />
      </LoadingRegion>
    );
  }
  if (types.status === "error" || people.status === "error" || draft.status === "error") {
    const failed = types.error ?? people.error ?? draft.error;
    const retry = () => {
      types.reload();
      people.reload();
      draft.reload();
    };
    return failed ? <PageError error={failed} onRetry={retry} title={draft.error ? "Could not open this draft" : "Could not load the issue form"} /> : null;
  }
  if (types.data.length === 0) {
    return (
      <EmptyState icon={FileText} title="No document types yet" headingLevel={3}>
        Document types and their templates appear here once a Superadmin sets them up.
      </EmptyState>
    );
  }
  if (draft.data && draft.data.status !== "draft") {
    return (
      <div className="p-4">
        <Alert tone="info" title="This document is already issued">
          Issued documents are locked. To correct one, revoke it and issue a new one.
        </Alert>
      </div>
    );
  }
  return <IssueFlow {...props} types={types.data} people={people.data} draft={draft.data} />;
}

function draftFrom(record: DocumentRecord | null, personId: string | null): IssueDraft {
  if (!record) return { ...EMPTY_DRAFT, personId };
  return { typeId: record.typeId, entityId: record.entityId, personId: record.person?.id ?? null, fields: record.fields };
}

function prefillKey(d: IssueDraft): string | null {
  return d.typeId && d.entityId && d.personId ? `${d.typeId}|${d.entityId}|${d.personId}` : null;
}

function IssueFlow({
  types,
  people,
  draft: savedDraft,
  personId: presetPerson,
  onDirty,
  confirming,
  onKeepEditing,
  onLeave,
  onOpenIssued,
  onChanged,
}: LoaderProps & { types: DocumentType[]; people: Person[]; draft: DocumentRecord | null }) {
  const { toast } = useToast();
  const initial = draftFrom(savedDraft, presetPerson);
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
    [key, step === 2],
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

  const change = (update: (f: IssueDraft) => IssueDraft) => {
    setStepError(null);
    onDirty(true);
    setForm(update);
  };

  const goTo = (index: number) => {
    setStepError(null);
    setStep(index);
  };

  const setField = (id: string, value: DocumentFields[string] | undefined) => {
    setServerErrors((e) => {
      if (!(id in e)) return e;
      const { [id]: _removed, ...rest } = e;
      return rest;
    });
    change((f) => {
      const fields = { ...f.fields };
      if (value === undefined || value === "") delete fields[id];
      else fields[id] = value;
      return { ...f, fields };
    });
  };

  const next = () => {
    if (step === 0) {
      if (!form.typeId) return setStepError("Choose a document type to continue.");
      if (!form.entityId) return setStepError("Choose Company or Lab to continue.");
      if (!form.personId) return setStepError("Choose who the document is for.");
    }
    if (step === 1 && type) {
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
      return false;
    }
    const saved = await saveDraft();
    if (!saved) return false;
    setDraftId(saved.id);
    setSavedAt(saved.updatedAt);
    onDirty(false);
    onChanged?.();
    toast({ title: "Draft saved", description: "Find it under Drafts in the Document Hub." });
    return true;
  };

  const onIssue = async () => {
    const record = await issue();
    if (record) {
      setIssued(record);
      onDirty(false);
      onChanged?.();
    }
  };

  // Field problems from the server send the issuer back to the details step.
  useEffect(() => {
    const details = issuing.error?.details?.fields;
    if (issuing.error?.code === "invalid_input" && details && typeof details === "object") {
      setServerErrors(details as Record<string, string>);
      setShowAllErrors(true);
      setStep(1);
    }
  }, [issuing.error]);

  const reset = () => {
    setForm({ ...EMPTY_DRAFT, personId: presetPerson });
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
    return <IssuedView record={issued} headingRef={headingRef} onIssueAnother={reset} onOpen={onOpenIssued ? () => onOpenIssued(issued) : undefined} />;
  }

  const isLast = step === ISSUE_STEPS.length - 1;
  const summary = [type?.name, form.entityId ? ENTITY_LABEL[form.entityId].name : null, person?.name].filter(Boolean).join(" · ");

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex flex-col gap-4 px-4 pt-4 sm:px-5">
        <Stepper
          label="Steps to issue a document"
          steps={ISSUE_STEPS.map((s, i) => ({ id: s.id, label: s.label, detail: i < step ? (i === 0 ? summary : "Filled in") : undefined }))}
          current={step}
          onStepSelect={goTo}
          className="max-sm:[&_small]:hidden"
        />
        <div className="flex flex-col gap-1">
          <h3 id="issue-step-title" ref={headingRef} tabIndex={-1} className="bb-section m-0 outline-none">
            <span className="bb-sr">
              Step {step + 1} of {ISSUE_STEPS.length}:{" "}
            </span>
            {STEP_TITLES[step]}
          </h3>
          {step > 0 && summary ? <Note>{summary}</Note> : null}
        </div>
      </div>

      <div className="flex-1 px-4 py-4 sm:px-5">
        {step === 0 && (
          <SetupStep
            types={types}
            people={people}
            form={form}
            onType={(typeId) => {
              const nextType = types.find((t) => t.id === typeId);
              setMergedKey(null);
              change((f) => ({
                ...f,
                typeId: nextType?.id ?? null,
                entityId: f.entityId && nextType?.entityIds.includes(f.entityId) ? f.entityId : null,
                fields: Object.fromEntries(Object.entries(f.fields).filter(([id]) => nextType?.fields.some((d) => d.id === id))),
              }));
            }}
            onEntity={(entityId) => change((f) => ({ ...f, entityId }))}
            onPerson={(personId) => change((f) => ({ ...f, personId }))}
          />
        )}
        {step === 1 && type && (
          <DetailsStep
            type={type}
            person={person}
            people={people}
            fields={form.fields}
            loading={prefill.status === "loading" && key !== mergedKey}
            showAllErrors={showAllErrors}
            serverErrors={serverErrors}
            onField={setField}
          />
        )}
        {step === 2 && type && form.entityId && person && (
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

      <div className="bb-sheet__sticky sticky bottom-0 z-10 flex flex-col gap-3 border-t border-separator bg-surface px-4 py-3 sm:px-5 fui:bg-[var(--hud-panel)]">
        {confirming ? (
          <Alert
            tone="attention"
            icon={TriangleAlert}
            title="Leave without saving?"
            urgent
            actions={
              <>
                <Button size="sm" variant="solid" onClick={() => void onSaveDraft().then((ok) => ok && onLeave())} busy={saving.busy} busyLabel="Saving...">
                  Save draft and close
                </Button>
                <Button size="sm" variant="secondary" onClick={onLeave}>
                  Discard changes
                </Button>
                <Button size="sm" variant="ghost" onClick={onKeepEditing}>
                  Keep editing
                </Button>
              </>
            }
          >
            Your changes are not saved yet.
          </Alert>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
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
          <Button variant="secondary" onClick={() => void onSaveDraft()} busy={saving.busy} busyLabel="Saving..." disabled={issuing.busy}>
            Save draft
          </Button>
          {isLast ? (
            <Button variant="solid" icon={Stamp} onClick={onIssue} busy={issuing.busy} busyLabel="Issuing..." disabled={prefill.status !== "ready" || !prefill.data}>
              Issue document
            </Button>
          ) : (
            <Button variant="solid" onClick={next}>
              Continue
              <ChevronRight className="bb-ico bb-ico--end" aria-hidden />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- Steps ----------

const STATUS_WORD: Record<Person["status"], string | null> = { active: null, invited: "Not joined yet", deactivated: "Deactivated" };

/** Type, entity and person on one screen. The person list is searchable. */
function SetupStep({
  types,
  people,
  form,
  onType,
  onEntity,
  onPerson,
}: {
  types: DocumentType[];
  people: Person[];
  form: IssueDraft;
  onType: (id: string) => void;
  onEntity: (id: EntityId) => void;
  onPerson: (id: string) => void;
}) {
  const type = types.find((t) => t.id === form.typeId);
  const personOptions = [...people]
    .filter((p) => p.status !== "deactivated" || p.id === form.personId)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({ value: p.id, label: [p.name, p.title ?? p.role.name, STATUS_WORD[p.status]].filter(Boolean).join(", ") }));
  return (
    <div className="flex flex-col gap-5">
      <Select
        id="issue-type"
        label="Document type"
        value={form.typeId ?? ""}
        placeholder="Choose a type"
        options={types.map((t) => ({ value: t.id, label: t.name }))}
        hint={type?.description}
        onChange={(event) => onType(event.target.value)}
      />
      <RadioGroup
        legend="Issuing entity"
        hint="The document uses this entity's letterhead and reference numbers."
        value={form.entityId ?? undefined}
        onValueChange={(v) => onEntity(v as EntityId)}
        className="[&>div]:grid [&>div]:grid-cols-1 sm:[&>div]:grid-cols-2 [&_.bb-choice]:min-w-0"
      >
        {ENTITY_IDS.map((id) => {
          const entity = ENTITY_LABEL[id];
          const available = !type || type.entityIds.includes(id);
          const prefix = id === "solutions" ? "BMS" : "BML";
          return (
            <Radio
              key={id}
              value={id}
              label={entity.name}
              icon={entity.icon}
              disabled={!available}
              description={
                !type
                  ? entity.legalName
                  : available
                    ? `${entity.legalName}. References start ${prefix}/${type.department}.`
                    : `${entity.legalName} has no ${type.name.toLowerCase()} template yet.`
              }
            />
          );
        })}
      </RadioGroup>
      <Select
        id="issue-person"
        label="Person"
        searchable
        searchPlaceholder="Search people"
        value={form.personId ?? ""}
        placeholder="Choose who it is for"
        options={personOptions}
        onChange={(event) => onPerson(event.target.value)}
      />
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

/** Text fields that name a colleague: chosen from a searchable list of people. */
const PERSON_FIELDS = new Set(["reportingTo"]);

/** "Farhan Mahmud, Lead Developer": the letter prints the name and the job title. */
function managerOptions(people: Person[], exceptId: string | undefined): { value: string; label: string }[] {
  return people
    .filter((p) => p.id !== exceptId && p.status !== "deactivated")
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => {
      const text = `${p.name}, ${p.title ?? p.role.name}`;
      return { value: text, label: text };
    });
}

function DetailsStep({
  type,
  person,
  people,
  fields,
  loading,
  showAllErrors,
  serverErrors,
  onField,
}: {
  type: DocumentType;
  person: Person | undefined;
  people: Person[];
  fields: DocumentFields;
  loading: boolean;
  showAllErrors: boolean;
  serverErrors: Record<string, string>;
  onField: (id: string, value: DocumentFields[string] | undefined) => void;
}) {
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const touch = (id: string) => setTouched((t) => (t.has(id) ? t : new Set(t).add(id)));
  const months = useMemo(() => monthOptions(), []);
  // Reports to: anyone active or invited, but not the person the document is for.
  const managers = useMemo(() => managerOptions(people, person?.id), [people, person?.id]);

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
        if (PERSON_FIELDS.has(def.id)) {
          const text = typeof value === "string" ? value : "";
          // A name typed before this was a picker stays as a choice, so it is not lost.
          const options = text && !managers.some((o) => o.value === text) ? [{ value: text, label: text }, ...managers] : managers;
          return (
            <Select
              key={def.id}
              {...common}
              searchable
              searchPlaceholder="Search people"
              value={text}
              placeholder="Choose a person"
              options={options}
              onChange={(event) => onField(def.id, event.target.value || undefined)}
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
  onOpen,
}: {
  record: DocumentRecord;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onIssueAnother: () => void;
  onOpen?: () => void;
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
    <div className="flex flex-col gap-4 p-4 sm:p-5">
      <section className="bb-empty" aria-labelledby="issued-title" role="status">
        <span className="bb-empty__icon bg-success-soft text-success" aria-hidden>
          <Stamp className="bb-ico" aria-hidden />
        </span>
        <h3 id="issued-title" ref={headingRef} tabIndex={-1} className="bb-empty__title bb-section m-0 outline-none">
          {record.typeName} issued
        </h3>
        <p className="bb-empty__text bb-muted m-0">
          Reference <span className="bb-mono text-text">{record.referenceNumber}</span>. {record.person?.name} gets a notification and finds it under My
          documents. It is filed under {record.typeId === "payslip" ? "Payroll" : "HR letters"}.
        </p>
        <div className="bb-empty__actions flex-wrap">
          <Button variant="solid" icon={Download} onClick={() => openPrintView(record.id)}>
            Download PDF
          </Button>
          {onOpen ? (
            <Button variant="secondary" icon={FileText} onClick={onOpen}>
              Open document
            </Button>
          ) : null}
          <Button variant="secondary" icon={Plus} onClick={onIssueAnother}>
            Issue another
          </Button>
        </div>
      </section>
      {data ? <ScaledDocument data={data} headingLevel={3} /> : null}
    </div>
  );
}