"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CircleX, FileText } from "lucide-react";
import { formatDate } from "@big-brain/shared";
import type { DocumentRecord, MyDocuments } from "@big-brain/types";
import { type DocumentItem, DocumentList, LoadingRegion, Note, Panel, Skeleton, SkeletonItem } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader } from "@/shell/page-header";
import { PageError } from "@/shell/states";
import { DocumentSheet } from "../components/document-sheet";
import { LibraryLink } from "../components/library-link";
import { DocumentStatusTag } from "../components/document-status";
import { UploadsPanel } from "../components/uploads-panel";
import { openPrintView, toDocumentItem } from "../lib/documents";

const SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "type", label: "Type" },
];

function sortItems(items: DocumentItem[], sort: string): DocumentItem[] {
  const time = (d: DocumentItem) => (d.issuedAt ? new Date(d.issuedAt).getTime() : 0);
  const out = [...items];
  if (sort === "oldest") out.sort((a, b) => time(a) - time(b));
  else if (sort === "type") out.sort((a, b) => a.title.localeCompare(b.title) || time(b) - time(a));
  else out.sort((a, b) => time(b) - time(a));
  return out;
}

function RevokedList({ documents }: { documents: DocumentRecord[] }) {
  if (documents.length === 0) return null;
  return (
    <Panel title="No longer valid" icon={CircleX} iconTone="danger" meta={`${documents.length}`}>
      <Note size="ui" className="mb-3">These were revoked. They stay on record, and the verify page shows them as revoked.</Note>
      <ul className="m-0 flex list-none flex-col p-0">
        {documents.map((doc) => (
          <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-separator py-2.5 first:border-t-0">
            <span className="flex min-w-0 flex-col">
              <span className="type-ui font-medium">{doc.title}</span>
              <span className="bb-muted type-meta">
                <span className="bb-mono">{doc.referenceNumber}</span>
                {doc.revokedAt ? ` · Revoked ${formatDate(doc.revokedAt)}` : ""}
              </span>
              {doc.revokedReason && <span className="bb-muted type-meta">{doc.revokedReason}</span>}
            </span>
            <DocumentStatusTag status="revoked" onPanel />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function UploadsSkeleton() {
  return (
    <div className="bb-panel bb-cut flex flex-col gap-4 p-4">
      <LoadingRegion label="Loading your files" className="flex flex-col gap-4">
        <Skeleton width={120} />
        <Skeleton shape="block" height={140} />
        <SkeletonItem leading="tile" />
        <SkeletonItem leading="tile" />
      </LoadingRegion>
    </div>
  );
}

/** HANDOFF page 20: my issued documents and my uploads. Everyone, own documents only. */
export default function MyDocumentsPage() {
  const { can } = useViewer();
  const mine = useResource(() => api.documents.mine(), []);
  const [sort, setSort] = useState("newest");
  const [viewing, setViewing] = useState<DocumentItem | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | undefined>(undefined);

  const items = useMemo(
    () => sortItems((mine.data?.documents ?? []).map(toDocumentItem).filter((d): d is DocumentItem => d !== null), sort),
    [mine.data, sort],
  );
  const revoked = (mine.data?.documents ?? []).filter((d) => d.status === "revoked");

  const download = (doc: DocumentItem) => {
    setDownloadingId(doc.id);
    openPrintView(doc.id);
    window.setTimeout(() => setDownloadingId(undefined), 1200);
  };

  const header = (
    <PageHeader
      title="My documents"
      description="Letters, certificates and payslips issued to you, and files you have added."
      actions={
        <>
          <LibraryLink />
          {can("admin") ? (
            <Link href={routes.documentHub} className="bb-btn bb-btn--secondary">
              <FileText className="bb-ico" aria-hidden />
              Open Document Hub
            </Link>
          ) : null}
        </>
      }
    />
  );

  if (mine.status === "error") {
    return (
      <div className="bb-cq bb-docs">
        {header}
        <PageError error={mine.error} onRetry={mine.reload} title="Could not load your documents" />
      </div>
    );
  }

  return (
    <div className="bb-cq bb-docs">
      {header}
      <div className="bb-split grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <DocumentList
            title="Issued to you"
            documents={items}
            loading={mine.status === "loading"}
            sort={sort}
            sortOptions={SORTS}
            onSortChange={setSort}
            onDownload={download}
            downloadingId={downloadingId}
            onView={setViewing}
            onOpen={setViewing}
            emptyTitle="No documents yet"
            emptyText="Payslips, letters and certificates appear here once they are issued to you. You get a notification each time."
            emptyAction={
              can("admin") ? (
                <Link href={routes.issueDocument} className="bb-btn">
                  <FileText className="bb-ico" aria-hidden />
                  Issue a document
                </Link>
              ) : undefined
            }
          />
          {mine.status === "ready" && <RevokedList documents={revoked} />}
        </div>
        {mine.status === "ready" ? (
          <UploadsPanel
            uploads={mine.data.uploads}
            onUploaded={(upload) =>
              mine.setData((current: MyDocuments) => ({ ...current, uploads: [upload, ...current.uploads] }))
            }
          />
        ) : (
          <UploadsSkeleton />
        )}
      </div>

      <DocumentSheet documentId={viewing?.id ?? null} title={viewing?.title} onClose={() => setViewing(null)} />
    </div>
  );
}
