"use client";

import Link from "next/link";
import { FileText, Paperclip } from "lucide-react";
import type { PersonDocuments } from "@big-brain/types";
import { formatDate } from "@big-brain/shared";
import { EmptyState, Panel, cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { ROW_LINK } from "@/modules/dashboards/components/pieces";
import { DocumentStatusTag } from "@/modules/documents/components/document-status";
import { TabData } from "./profile-parts";

export function DocumentsTab({ personId, first }: { personId: string; first: string }) {
  const docs = useResource(() => api.people.profileDocuments(personId), [personId]);
  return (
    <TabData resource={docs} label="their documents">
      {(data) => <DocumentsBody docs={data} first={first} personId={personId} />}
    </TabData>
  );
}

function DocumentsBody({ docs, first, personId }: { docs: PersonDocuments; first: string; personId: string }) {
  const { viewer } = useViewer();
  const own = viewer.id === personId;
  return (
    <div className="flex flex-col gap-5">
      <Panel title="Issued documents" icon={FileText} meta={`${docs.documents.length}`}>
        {docs.documents.length === 0 ? (
          <EmptyState icon={FileText} title="No documents" headingLevel={4}>
            Certificates and payslips issued to {first} show here.
          </EmptyState>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0" aria-label="Issued documents">
            {docs.documents.map((d) => (
              <li key={d.id}>
                <Link href={own ? routes.documents : `${routes.documentHub}?id=${encodeURIComponent(d.id)}`} className={cx(ROW_LINK, "flex-wrap")}>
                  <span className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
                    <span className="bb-row__title type-ui font-semibold">{d.title}</span>
                    <span className="bb-row__meta bb-muted type-meta">
                      {d.referenceNumber ?? "No reference yet"}
                      {d.issuedAt ? ` · ${formatDate(d.issuedAt)}` : ""}
                    </span>
                  </span>
                  <DocumentStatusTag status={d.status} onPanel />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {docs.uploads.length > 0 ? (
        <Panel title="Uploaded files" icon={Paperclip} meta={`${docs.uploads.length}`}>
          <ul className="m-0 flex list-none flex-col p-0" aria-label="Uploaded files">
            {docs.uploads.map((u) => (
              <li key={u.id} className="flex min-h-11 flex-col justify-center gap-0.5 border-t border-separator py-2 first:border-t-0">
                <span className="type-ui font-semibold text-text">{u.title}</span>
                <span className="bb-muted type-meta">
                  {u.fileName} · {formatDate(u.uploadedAt)}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
