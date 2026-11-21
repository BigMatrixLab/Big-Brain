"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";
import { Alert, EmptyState } from "@big-brain/ui";
import { ApiError } from "@big-brain/api-client";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader } from "@/shell/page-header";
import { PageError, PageSkeleton, RequireLevel } from "@/shell/states";
import { IssueFlow } from "../components/issue-flow";
import { issuableTypes } from "../lib/issue-form";

/**
 * HANDOFF page 22: type, entity, person, details, preview, then issue. Admin and Superadmin.
 * Opened from a person's Documents tab (`?person=`, no Person step) or from an invite
 * (`?person=&invite=1`: offer and appointment letters, then the invite email goes out).
 */
export default function IssueDocumentPage() {
  return (
    <RequireLevel level="admin">
      <IssueDocumentLoader />
    </RequireLevel>
  );
}

function IssueDocumentLoader() {
  const params = useSearchParams();
  const draftId = params.get("draft");
  const personParam = params.get("person");
  const invite = params.get("invite") === "1";
  const { can } = useViewer();
  const types = useResource(() => api.documents.types(), []);
  const people = useResource(() => api.people.list(), []);
  const draft = useResource(() => (draftId ? api.documents.get(draftId) : Promise.resolve(null)), [draftId]);

  const lockedId = personParam ?? draft.data?.person?.id ?? null;
  const locked = lockedId && people.status === "ready" ? people.data.find((p) => p.id === lockedId) : undefined;
  const backHref = locked ? routes.personDocuments(locked.id) : routes.people;
  const crumbs = [{ label: "People", href: routes.people }, ...(locked ? [{ label: locked.name, href: backHref }] : [])];
  const header = <PageHeader title={invite ? "Issue a letter with the invite" : "Issue a document"} breadcrumbs={crumbs} />;

  if (types.status === "loading" || people.status === "loading" || draft.status === "loading") {
    return (
      <>
        {header}
        <PageSkeleton label="Loading document types" />
      </>
    );
  }
  const missing = lockedId && !locked ? new ApiError("not_found", "That person is not in the People list. Open someone from People.", 404) : null;
  if (types.status === "error" || people.status === "error" || draft.status === "error" || missing) {
    const failed = types.error ?? people.error ?? draft.error ?? missing;
    const retry = () => {
      types.reload();
      people.reload();
      draft.reload();
    };
    const title = draft.error ? "Could not open this draft" : missing ? "We could not find that person" : "Could not load the issue form";
    return (
      <>
        {header}
        {failed && <PageError error={failed} onRetry={retry} title={title} />}
      </>
    );
  }
  const offered = issuableTypes(types.data, { personStatus: locked?.status, superadmin: can("superadmin"), keep: draft.data?.typeId });
  if (offered.length === 0) {
    return (
      <>
        {header}
        <EmptyState
          icon={FileText}
          title="No document types yet"
          headingLevel={2}
          panel
          action={
            <Link href={backHref} className="bb-btn bb-btn--secondary">
              <ArrowLeft className="bb-ico" aria-hidden />
              {locked ? `Back to ${locked.name}` : "Back to People"}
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
          Issued documents are locked. To correct one, revoke it on the person&apos;s Documents tab and issue a new one.
        </Alert>
      </>
    );
  }

  return (
    <IssueFlow
      key={draft.data?.id ?? "new"}
      types={offered}
      people={people.data}
      draft={draft.data}
      header={header}
      lockedPerson={locked}
      invite={invite && locked?.status === "invited"}
    />
  );
}
