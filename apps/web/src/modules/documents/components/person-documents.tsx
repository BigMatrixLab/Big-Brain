"use client";

import Link from "next/link";
import { Stamp } from "lucide-react";
import type { PersonAccount } from "@big-brain/types";
import { routes } from "@/shared/nav/routes";
import { DocumentTable } from "./document-table";

export interface PersonDocumentsProps {
  person: PersonAccount;
  /** A document to open on arrival (`?doc=`). */
  openId?: string | null;
}

/**
 * A person's Documents tab in People (finance v2 plan, section 5): what was issued to them and
 * Issue document. Admin and Superadmin; the API enforces it and audits every document opened.
 */
export function PersonDocuments({ person, openId }: PersonDocumentsProps) {
  const first = person.name.split(" ")[0] ?? person.name;
  const invited = person.status === "invited";
  return (
    <section aria-labelledby="person-documents-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="person-documents-title" className="bb-section m-0">
            Documents
          </h2>
          <p className="bb-muted m-0 type-meta">
            {invited
              ? `${first} has not joined yet, so only an offer or appointment letter can be issued.`
              : `Letters and certificates issued to ${first}. Opening one is recorded in the audit log.`}
          </p>
        </div>
        <Link href={routes.issueDocument({ person: person.id })} className="bb-btn bb-btn--solid">
          <Stamp className="bb-ico" aria-hidden />
          Issue document
        </Link>
      </div>
      <DocumentTable
        scope={{ personId: person.id }}
        caption={`${person.name}'s documents`}
        initialOpenId={openId}
        emptyTitle="No documents yet"
        emptyText={
          invited
            ? `Issue ${first}'s offer or appointment letter. ${first} can read it after accepting the invite.`
            : `Certificates and letters issued to ${first} appear here. Payslips are issued from Finance payroll.`
        }
      />
    </section>
  );
}
