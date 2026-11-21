"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FileSpreadsheet, Users } from "lucide-react";
import { Alert } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { useEntityFilter } from "@/shell/entity-filter";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, RequireLevel } from "@/shell/states";
import { DocumentTable } from "@/modules/documents/components/document-table";

const CRUMBS = [{ label: "Finance", href: routes.finance }];

/**
 * Finance documents (finance v2 plan, section 5): payslips issued from payroll. Funder reports are not
 * stored: they are exported on demand from a fund sheet or the overview (Export menu), so a note points
 * there. Superadmin only; opening someone's payslip is audited.
 */
export default function FinanceDocumentsPage() {
  return (
    <RequireLevel level="superadmin" fallback={<FinanceDocumentsNoAccess />}>
      <FinanceDocuments />
    </RequireLevel>
  );
}

function FinanceDocumentsNoAccess() {
  usePageTitle("Finance documents", { breadcrumbs: CRUMBS });
  return (
    <NoAccess>
      Finance documents are limited to Superadmins. Your own payslips are under{" "}
      <Link className="bb-link" href={routes.salary}>
        My salary
      </Link>
      .
    </NoAccess>
  );
}

function FinanceDocuments() {
  const { entity } = useEntityFilter();
  const openId = useSearchParams().get("doc");
  return (
    <>
      <PageHeader
        title="Finance documents"
        breadcrumbs={CRUMBS}
        description="Payslips issued from payroll. Opening someone's payslip is recorded in the audit log."
        actions={
          <Link href={routes.payroll()} className="bb-btn bb-btn--secondary">
            <Users className="bb-ico" aria-hidden />
            View payroll
          </Link>
        }
      />
      <Alert tone="info" icon={FileSpreadsheet} title="Funder reports" className="mb-6">
        Fund sheets and the funding portfolio are exported when you need them, as Excel or as a PDF on letterhead. Use{" "}
        <strong>Export</strong> on a fund sheet, or on the{" "}
        <Link className="bb-link" href={routes.finance}>
          Finance overview
        </Link>{" "}
        for the portfolio with its current filters.
      </Alert>
      <DocumentTable
        scope={{ type: "payslip", entity }}
        caption="Payslips"
        showPerson
        initialOpenId={openId}
        emptyTitle="No payslips yet"
        emptyText="Payslips you generate in payroll appear here, on Solutions or Lab letterhead."
        emptyAction={
          <Link href={routes.payroll()} className="bb-btn">
            <Users className="bb-ico" aria-hidden />
            View payroll
          </Link>
        }
      />
    </>
  );
}
