"use client";

import Link from "next/link";
import { BadgeCheck, Building2, CalendarDays, CircleX, Download, Hash, Pencil, PenLine, ShieldCheck, User, type LucideIcon } from "lucide-react";
import { formatDate } from "@big-brain/shared";
import type { DocumentRecord } from "@big-brain/types";
import { Alert, Button, LoadingRegion, Note, Skeleton, SkeletonText } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { Sheet, SheetActions } from "@/shell/sheet";
import { PageError } from "@/shell/states";
import { continueDraftRoute, ENTITY_LABEL, renderDataFor } from "../lib/documents";
import { useDocumentDownload } from "../lib/use-document-download";
import { useSignatureLookup } from "../lib/use-signature-url";
import { DocumentStatusTag } from "./document-status";
import { ScaledDocument } from "./scaled-document";

export interface DocumentSheetProps {
  /** Document to show; the sheet is closed while null. */
  documentId: string | null;
  /** Title while loading, from the row that opened it. */
  title?: string;
  onClose: () => void;
  /** Shows Revoke for issued documents (Admin and Superadmin). */
  onRevoke?: (doc: DocumentRecord) => void;
  /** Called with the loaded record, so lists can refresh a stale row. */
  onLoaded?: (doc: DocumentRecord) => void;
}

/** A fact: a row of the icon list, drawn by each theme. */
function Meta({ label, icon: Icon, children }: { label: string; icon?: LucideIcon; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="bb-label m-0">
        {Icon ? <Icon className="bb-ico inline-block" aria-hidden /> : null}
        {label}
      </dt>
      <dd className="m-0 min-w-0 type-ui">{children}</dd>
    </div>
  );
}

/** A document in a side sheet: facts, the letterhead preview and Download PDF. */
export function DocumentSheet({ documentId, title, onClose, onRevoke, onLoaded }: DocumentSheetProps) {
  const open = documentId !== null;
  return (
    <Sheet open={open} onClose={onClose} title={title ?? "Document"}>
      {documentId ? <DocumentBody id={documentId} onClose={onClose} onRevoke={onRevoke} onLoaded={onLoaded} /> : null}
    </Sheet>
  );
}

/** The letter itself: facts, the letterhead preview, Download PDF and Revoke. Also used inside the Hub's document sheet. */
export function DocumentBody({ id, onClose, onRevoke, onLoaded, children }: { id: string; children?: React.ReactNode } & Pick<DocumentSheetProps, "onClose" | "onRevoke" | "onLoaded">) {
  const pdf = useDocumentDownload();
  const doc = useResource(async () => {
    const record = await api.documents.get(id);
    onLoaded?.(record);
    return record;
  }, [id]);
  const signature = useSignatureLookup(doc.status === "ready" ? doc.data.signatory?.signatureFileId : null);

  if (doc.status === "loading") {
    return (
      <LoadingRegion label="Loading document" className="flex flex-col gap-4 p-4">
        <SkeletonText lines={["60%", "40%"]} />
        <Skeleton shape="block" height={360} />
      </LoadingRegion>
    );
  }
  if (doc.status === "error") {
    return <PageError error={doc.error} onRetry={doc.reload} title="Could not open this document" />;
  }

  const record = doc.data;
  const data = renderDataFor(record);
  const entity = record.entityId ? ENTITY_LABEL[record.entityId] : null;
  const EntityIcon = entity?.icon;

  return (
    <div className="flex flex-col gap-4 p-4">
      {record.viewAudited && (
        <Alert tone="info" icon={ShieldCheck} title="This view is recorded">
          Opening someone else&apos;s document is written to the audit log.
        </Alert>
      )}
      {record.status === "revoked" && (
        <Alert tone="danger" icon={CircleX} title={`Revoked on ${record.revokedAt ? formatDate(record.revokedAt) : "an earlier date"}`}>
          {record.revokedReason}
          {record.revokedBy ? ` (${record.revokedBy.name})` : ""}
        </Alert>
      )}

      <dl className="bb-sheetfacts m-0">
        <Meta label="Reference" icon={Hash}>
          <span className="bb-mono">{record.referenceNumber ?? "Not issued"}</span>
        </Meta>
        <Meta label="Status" icon={BadgeCheck}>
          <DocumentStatusTag status={record.status} onPanel />
        </Meta>
        <Meta label="Entity" icon={Building2}>
          {entity && EntityIcon ? (
            <span className="inline-flex items-center gap-1.5">
              <EntityIcon className="bb-ico text-text-muted" aria-hidden />
              {entity.name}
            </span>
          ) : (
            "Not chosen yet"
          )}
        </Meta>
        <Meta label="Issued to" icon={User}>{record.person?.name ?? "Not chosen yet"}</Meta>
        <Meta label="Issued" icon={CalendarDays}>{record.issuedAt ? formatDate(record.issuedAt) : "Not issued"}</Meta>
        <Meta label="Issued by" icon={PenLine}>{record.issuedBy?.name ?? "Not issued"}</Meta>
      </dl>

      {data ? (
        <section aria-label="Document preview" className="flex flex-col gap-2">
          <ScaledDocument data={data} headingLevel={3} />
        </section>
      ) : null}

      <SheetActions>
      <div className="flex flex-wrap gap-2 border-t border-separator pt-4">
        {record.status === "draft" ? (
          <Link href={continueDraftRoute(record.id)} className="bb-btn bb-btn--solid" onClick={onClose}>
            <Pencil className="bb-ico" aria-hidden />
            Continue draft
          </Link>
        ) : (
          <Button variant="solid" icon={Download} onClick={() => void pdf.download(record)} busy={pdf.downloadingId === record.id || signature.preparing} busyLabel={signature.preparing ? "Preparing signature..." : "Downloading..."}>
            Download PDF
          </Button>
        )}
        {onRevoke && record.status === "issued" && (
          <Button variant="secondary" icon={CircleX} onClick={() => onRevoke(record)}>
            Revoke
          </Button>
        )}
      </div>
      </SheetActions>
      {children}
    </div>
  );
}
