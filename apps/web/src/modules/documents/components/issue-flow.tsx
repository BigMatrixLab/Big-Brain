"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronRight, CloudCheck, Stamp } from "lucide-react";
import { formatTime } from "@big-brain/shared";
import type { DocumentFields, DocumentRecord, DocumentType, EntityId, Person } from "@big-brain/types";
import { Alert, Button, Stepper, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { ENTITY_LABEL, verifyUrl } from "../lib/documents";
import { fieldErrors, firstIncompleteStep, ISSUE_STEPS, mergePrefill, visibleSteps, type IssueDraft, type IssueStepId } from "../lib/issue-form";
import { DetailsStep, EntityStep, PersonStep, PreviewStep, TypeStep } from "./issue-steps";
import { IssuedView } from "./issued-view";

const EMPTY_DRAFT: IssueDraft = { typeId: null, entityId: null, personId: null, fields: {} };
const STEP_TITLES: Record<IssueStepId, string> = {
  type: "Choose the document type",
  entity: "Choose the issuing entity",
  person: "Choose the person",
  details: "Fill in the details",
  preview: "Check the preview",
};

function draftFrom(record: DocumentRecord | null, personId: string | null): IssueDraft {
  if (!record) return { ...EMPTY_DRAFT, personId };
  return { typeId: record.typeId, entityId: record.entityId, personId: record.person?.id ?? personId, fields: record.fields };
}

function prefillKey(d: IssueDraft): string | null {
  return d.typeId && d.entityId && d.personId ? `${d.typeId}|${d.entityId}|${d.personId}` : null;
}

export interface IssueFlowProps {
  types: DocumentType[];
  people: Person[];
  draft: DocumentRecord | null;
  header: ReactNode;
  /** The person the flow opened for. The Person step is left out. */
  lockedPerson?: Person;
  /** Part of an invite: the invite email goes out once the letter is issued. */
  invite: boolean;
}

/** What the person is told, in the preview and after issuing. */
function nextFor(name: string, invited: boolean): string {
  return invited
    ? `${name} can read it in Big Brain after accepting the invite.`
    : `${name} gets a notification and finds it in Settings, Documents.`;
}

/** The issue flow itself (HANDOFF page 22): steps, draft saving, issuing, and the invite email. */
export function IssueFlow({ types, people, draft: savedDraft, header, lockedPerson, invite }: IssueFlowProps) {
  const { toast } = useToast();
  const steps = visibleSteps(Boolean(lockedPerson));
  const initial = draftFrom(savedDraft, lockedPerson?.id ?? null);
  const [form, setForm] = useState<IssueDraft>(initial);
  const [step, setStep] = useState(() => {
    if (!savedDraft) return 0;
    const id = ISSUE_STEPS[firstIncompleteStep(initial, types.find((t) => t.id === initial.typeId))]?.id;
    return Math.max(0, steps.findIndex((s) => s.id === id));
  });
  const stepId: IssueStepId = steps[step]?.id ?? "type";
  const [inviteSent, setInviteSent] = useState<"sending" | "sent" | "failed" | null>(null);
  const [draftId, setDraftId] = useState<string | null>(savedDraft?.id ?? null);
  const [savedAt, setSavedAt] = useState<string | null>(savedDraft?.updatedAt ?? null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [issued, setIssued] = useState<DocumentRecord | null>(null);
  const [mergedKey, setMergedKey] = useState<string | null>(savedDraft ? prefillKey(initial) : null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Set by user actions that change the step; the page load (and StrictMode's second effect run) never moves focus.
  const focusHeading = useRef(false);

  const type = types.find((t) => t.id === form.typeId);
  const person = people.find((p) => p.id === form.personId);
  const key = prefillKey(form);

  const prefill = useResource(
    () =>
      form.typeId && form.entityId && form.personId
        ? api.documents.prefill({ typeId: form.typeId, entityId: form.entityId, personId: form.personId })
        : Promise.resolve(null),
    [key, stepId === "preview"],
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
    if (!focusHeading.current) return;
    focusHeading.current = false;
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
    focusHeading.current = index !== step;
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
    if (stepId === "type" && !form.typeId) return setStepError("Choose a document type to continue.");
    if (stepId === "entity" && !form.entityId) return setStepError("Choose Solutions or Lab to continue.");
    if (stepId === "person" && !form.personId) return setStepError("Choose who the document is for.");
    if (stepId === "details" && type) {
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
    if (!form.personId) {
      setStepError("Choose the person before saving a draft, so it shows on their Documents tab.");
      return;
    }
    const saved = await saveDraft();
    if (saved) {
      setDraftId(saved.id);
      setSavedAt(saved.updatedAt);
      const owner = person ? `${person.name}'s` : "the person's";
      toast({ title: "Draft saved", description: `Find it on ${owner} Documents tab to carry on later.` });
    }
  };

  /** In an invite, the invite email goes out once the letter exists, so it can point to it. */
  const sendInvite = async (personId: string) => {
    setInviteSent("sending");
    try {
      await api.people.resendInvite(personId);
      setInviteSent("sent");
    } catch {
      setInviteSent("failed");
    }
  };

  const onIssue = async () => {
    const record = await issue();
    if (!record) return;
    focusHeading.current = true;
    setIssued(record);
    if (invite && record.person) await sendInvite(record.person.id);
  };

  // Field problems from the server send the issuer back to the details step.
  useEffect(() => {
    const details = issuing.error?.details?.fields;
    if (issuing.error?.code === "invalid_input" && details && typeof details === "object") {
      setServerErrors(details as Record<string, string>);
      setShowAllErrors(true);
      focusHeading.current = true;
      setStep(Math.max(0, steps.findIndex((s) => s.id === "details")));
    }
  }, [issuing.error]);

  const reset = () => {
    setForm({ ...EMPTY_DRAFT, personId: lockedPerson?.id ?? null });
    setDraftId(null);
    setSavedAt(null);
    setIssued(null);
    setMergedKey(null);
    setShowAllErrors(false);
    setServerErrors({});
    setStepError(null);
    focusHeading.current = true;
    setStep(0);
  };

  if (issued) {
    return (
      <>
        {header}
        <IssuedView
          record={issued}
          headingRef={headingRef}
          onIssueAnother={reset}
          backHref={issued.person ? routes.personDocuments(issued.person.id) : routes.people}
          backLabel={issued.person ? `Open ${issued.person.name}'s documents` : "Go to People"}
          next={
            invite && issued.person ? (
              <InviteNote name={issued.person.name} email={person?.email} state={inviteSent} onRetry={() => void sendInvite(issued.person!.id)} />
            ) : (
              nextFor(issued.person?.name ?? "The person", person?.status === "invited")
            )
          }
        />
      </>
    );
  }

  const isLast = step === steps.length - 1;
  const summary = [type?.name, form.entityId ? ENTITY_LABEL[form.entityId].name : null, person?.name].filter(Boolean).join(" · ");

  return (
    <>
      {header}
      <Stepper
        label="Steps to issue a document"
        steps={steps.map((s, i) => ({
          id: s.id,
          label: s.label,
          detail: i < step ? stepDetail(s.id, form, type, person) : undefined,
        }))}
        current={step}
        onStepSelect={goTo}
        className="mb-6 max-sm:[&_small]:hidden"
      />

      <section className="bb-panel bb-cut flex flex-col" aria-labelledby="issue-step-title">
        <div className="flex flex-col gap-1 border-b border-separator px-4 py-4 sm:px-6">
          <h2 id="issue-step-title" ref={headingRef} tabIndex={-1} className="bb-section m-0 outline-none focus-visible:shadow-none">
            <span className="bb-sr">
              Step {step + 1} of {steps.length}:{" "}
            </span>
            {STEP_TITLES[stepId]}
          </h2>
          {step > 0 && summary ? <p className="bb-muted m-0 type-meta">{summary}</p> : null}
        </div>

        <div className="px-4 py-5 sm:px-6">
          {stepId === "type" && (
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
          {stepId === "entity" && type && (
            <EntityStep
              type={type}
              value={form.entityId}
              onChange={(entityId) => {
                setStepError(null);
                setForm((f) => ({ ...f, entityId }));
              }}
            />
          )}
          {stepId === "person" && (
            <PersonStep
              people={people}
              value={form.personId}
              onChange={(personId) => {
                setStepError(null);
                setForm((f) => ({ ...f, personId }));
              }}
            />
          )}
          {stepId === "details" && type && (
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
          {stepId === "preview" && type && form.entityId && person && (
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
              next={
                invite
                  ? `${person.name} gets the invite email with a link to it once you issue.`
                  : nextFor(person.name, person.status === "invited")
              }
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

function stepDetail(id: IssueStepId, form: IssueDraft, type: DocumentType | undefined, person: Person | undefined): string | undefined {
  if (id === "type") return type?.name;
  if (id === "entity") return form.entityId ? ENTITY_LABEL[form.entityId].name : undefined;
  if (id === "person") return person?.name;
  if (id === "details") return "Filled in";
  return undefined;
}

function InviteNote({ name, email, state, onRetry }: { name: string; email?: string; state: "sending" | "sent" | "failed" | null; onRetry: () => void }) {
  if (state === "failed") {
    return (
      <span role="alert">
        The invite email could not be sent.{" "}
        <button type="button" className="bb-link cursor-pointer" onClick={onRetry}>
          Send the invite
        </button>
      </span>
    );
  }
  if (state === "sent") return <>Invite sent to {email ?? name}, with a link to the letter after setup.</>;
  return <>Sending the invite to {email ?? name}...</>;
}
