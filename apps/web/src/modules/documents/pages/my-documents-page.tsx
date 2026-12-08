"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CircleX, FilePlus2, FileText } from "lucide-react";
import type { HubItem } from "@big-brain/types";
import { formatDate } from "@big-brain/shared";
import type { DocumentRecord, DocumentRequest, MyDocuments } from "@big-brain/types";
import { Button, type DocumentItem, DocumentList, LoadingRegion, Note, Panel, Skeleton, SkeletonItem } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useDownloadFile } from "@/shared/files/use-download-file";
import { useQueryParams } from "@/shared/nav/use-query-params";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader } from "@/shell/page-header";
import { PageError } from "@/shell/states";
import { ExplorerLayout } from "../components/explorer/explorer-view";
import { LayoutSwitch } from "../components/explorer/layout-switch";
import { DocumentSheet } from "../components/document-sheet";
import { MyRequestsPanel, RequestDocumentDialog } from "../components/document-requests";
import { DocumentStatusTag } from "../components/document-status";
import { ProjectFilesPanel } from "../components/project-files-panel";
import { UploadsPanel } from "../components/uploads-panel";
import { issueRoute, toDocumentItem } from "../lib/documents";
import { useDocumentsLayout } from "../lib/explorer";
import { useDocumentDownload } from "../lib/use-document-download";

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
  const requests = useResource(() => api.documents.myRequests(), []);
  const [asking, setAsking] = useState(false);
  const [sort, setSort] = useState("newest");
  const [viewing, setViewing] = useState<DocumentItem | null>(null);
  const pdf = useDocumentDownload();
  const downloadingId = pdf.downloadingId ?? undefined;
  const { download: saveFile } = useDownloadFile();
  const [params, updateParams] = useQueryParams();
  const [layout, setLayout] = useDocumentsLayout(params, updateParams);
  const [version, setVersion] = useState(0);
  const [opened, setOpened] = useState<{ id: string; title: string } | null>(null);

  const items = useMemo(
    () => sortItems((mine.data?.documents ?? []).map(toDocumentItem).filter((d): d is DocumentItem => d !== null), sort),
    [mine.data, sort],
  );
  const revoked = (mine.data?.documents ?? []).filter((d) => d.status === "revoked");

  const download = (doc: DocumentItem) => {
    const record = mine.data?.documents.find((d) => d.id === doc.id);
    void pdf.download(record ?? doc.id);
  };

  // From the explorer: a letter opens in the sheet, a file you added downloads.
  const openFile = (item: HubItem) => {
    if (item.kind === 'issued') setOpened({ id: item.id, title: item.title });
    else if (item.file) void saveFile(item.file.id, item.file.fileName, () => api.documents.uploadFileUrl(item.id, { download: true }));
  };

  const header = (
    <PageHeader
      title="My documents"
      description="Letters, certificates and payslips issued to you, and files you have added."
      actions={
        <>
          <LayoutSwitch layout={layout} onChange={setLayout} />
          <Button variant="solid" icon={FilePlus2} onClick={() => setAsking(true)}>
            Request a document
          </Button>
        </>
      }
    />
  );

  if (mine.status === "error") {
    return (
      <>
        {header}
        <PageError error={mine.error} onRetry={mine.reload} title="Could not load your documents" />
      </>
    );
  }

  return (
    <>
      {header}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          {layout === 'explorer' ? (
            <ExplorerLayout params={params} update={updateParams} version={version} onOpenFile={openFile} />
          ) : (
          <>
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
                <Link href={issueRoute()} className="bb-btn">
                  <FileText className="bb-ico" aria-hidden />
                  Issue a document
                </Link>
              ) : undefined
            }
          />
          {mine.status === "ready" && <RevokedList documents={revoked} />}
          {mine.status === "ready" && <ProjectFilesPanel items={mine.data.projectFiles ?? []} />}
          </>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
        <MyRequestsPanel
          requests={requests.status === "ready" ? requests.data : []}
          loading={requests.status === "loading"}
          onRequest={() => setAsking(true)}
          onOpenDocument={(r) => r.documentId && setOpened({ id: r.documentId, title: r.typeName })}
          onWithdrawn={(done) => requests.setData((current: DocumentRequest[]) => current.map((r) => (r.id === done.id ? done : r)))}
        />
        {mine.status === "ready" ? (
          <UploadsPanel
            uploads={mine.data.uploads}
            onUploaded={(upload) => {
              mine.setData((current: MyDocuments) => ({ ...current, uploads: [upload, ...current.uploads] }));
              // In your explorer a new file lands in the folder you have open.
              const folderId = layout === 'explorer' && !params.get('explorer') ? params.get('folder') : null;
              if (folderId) void api.documents.placeInExplorer({ items: [{ kind: 'upload', id: upload.id }], folderId }).catch(() => undefined).finally(() => setVersion((n) => n + 1));
              else setVersion((n) => n + 1);
            }}
            onDismissed={(id) =>
              mine.setData((current: MyDocuments) => ({ ...current, uploads: current.uploads.map((u) => (u.id === id ? { ...u, changes: undefined } : u)) }))
            }
          />
        ) : (
          <UploadsSkeleton />
        )}
        </div>
      </div>

      <RequestDocumentDialog open={asking} onClose={() => setAsking(false)} onRequested={(r) => requests.setData((current: DocumentRequest[]) => [r, ...current])} />

      <DocumentSheet documentId={opened?.id ?? viewing?.id ?? null} title={opened?.title ?? viewing?.title} onClose={() => { setViewing(null); setOpened(null); }} />
    </>
  );
}
