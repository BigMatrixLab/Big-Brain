"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Download, Pencil, Plus, Trash2 } from "lucide-react";
import type { FinanceTransaction, FundSheet } from "@big-brain/types";
import { formatTaka } from "@big-brain/shared";
import { Alert, Button, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, PageError, PageSkeleton, RequireLevel } from "@/shell/states";
import { CategorySummary } from "../components/category-summary";
import { ExpenseRegister } from "../components/expense-register";
import { FundFormModal } from "../components/fund-form-modal";
import { FundHeaderCard } from "../components/fund-header-card";
import { TransactionModal } from "../components/transaction-modal";
import { VoidModal } from "../components/void-modal";
import { csvFileName } from "../lib/finance-view";
import { FUND_TYPE_LABEL, REGISTER_DEFAULT, tagsText, type RegisterFilter } from "../lib/fund-view";

/** Fund sheet in the owner's grant sheet layout (finance-v2-plan.md, section 2). Superadmin only. */
export default function FundSheetPage() {
  return (
    <RequireLevel level="superadmin" fallback={<FundNoAccess />}>
      <FundSheetView />
    </RequireLevel>
  );
}

const FUND_CRUMBS = [{ label: "Finance", href: routes.finance }];

/** The no-access state is the page's only h1, so the header only sets the titles. */
function FundNoAccess() {
  usePageTitle("Fund", { breadcrumbs: FUND_CRUMBS });
  return (
    <NoAccess>
      Fund sheets are limited to Superadmins. You can still see{" "}
      <Link className="bb-link" href={routes.expenseRequests}>
        your expense requests
      </Link>
      .
    </NoAccess>
  );
}

function FundSheetView() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const sheet = useResource(() => api.finance.fund(id), [id]);
  // Keep showing the sheet while it reloads after a change, so filters and scroll stay put.
  const last = useRef<FundSheet | null>(null);
  if (sheet.status === "ready") last.current = sheet.data;
  if (sheet.status === "error" || last.current?.fund.id !== id) last.current = sheet.status === "ready" ? sheet.data : null;
  const shown = last.current;

  if (!id) {
    return (
      <>
        <PageHeader title="Fund" breadcrumbs={[{ label: "Finance", href: routes.finance }]} />
        <PageError error={{ code: "not_found", message: "No fund was named in the link. Open a fund from Finance." }} />
      </>
    );
  }
  if (sheet.status === "loading" && !shown) {
    return (
      <>
        <PageHeader title="Fund" breadcrumbs={[{ label: "Finance", href: routes.finance }]} />
        <PageSkeleton label="Loading the fund sheet" />
      </>
    );
  }
  if (sheet.status === "error") {
    if (sheet.error.code === "forbidden") return <FundNoAccess />;
    return (
      <>
        <PageHeader title="Fund" breadcrumbs={[{ label: "Finance", href: routes.finance }]} />
        <PageError error={sheet.error} onRetry={sheet.reload} title="Could not load this fund" />
      </>
    );
  }
  if (!shown) return null;
  return <Sheet sheet={shown} reload={sheet.reload} initialHead={params.get("head") ?? "all"} />;
}

function Sheet({ sheet, reload, initialHead }: { sheet: FundSheet; reload: () => void; initialHead: string }) {
  const { fund, closedMonths } = sheet;
  const { toast } = useToast();
  const [filter, setFilter] = useState<RegisterFilter>({ ...REGISTER_DEFAULT, headId: fund.heads.some((h) => h.id === initialHead) ? initialHead : "all" });
  const [adding, setAdding] = useState(false);
  const [editingFund, setEditingFund] = useState(false);
  const [editing, setEditing] = useState<FinanceTransaction | null>(null);
  const [voiding, setVoiding] = useState<FinanceTransaction | null>(null);
  const projects = useResource(() => api.finance.requestFormOptions().then((o) => o.projects), []);
  const [exportFund, exportState] = useAction(() => api.finance.exportFund(fund.id));
  const [exportError, setExportError] = useState<string | null>(null);

  const download = async () => {
    setExportError(null);
    const result = await exportFund();
    if (!result) {
      setExportError("The export did not finish. Try again in a moment.");
      return;
    }
    const blob = new Blob(["﻿", result.csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = csvFileName(result.fileName);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast({ tone: "success", icon: Download, title: "Fund sheet exported", description: `${result.fileName} is in your downloads.` });
  };

  return (
    <>
      <PageHeader
        title={fund.name}
        breadcrumbs={[{ label: "Finance", href: routes.finance }]}
        description={`${fund.entityId === "lab" ? "Lab" : "Solutions"} · ${tagsText(fund.tags) || FUND_TYPE_LABEL[fund.type]}${fund.code ? ` · ${fund.code}` : ""}`}
        actions={
          <>
            <Button variant="secondary" icon={Download} onClick={download} busy={exportState.busy} busyLabel="Exporting...">
              Export CSV
            </Button>
            <Button variant="secondary" icon={Pencil} onClick={() => setEditingFund(true)}>
              Edit fund
            </Button>
            <Button variant="solid" icon={Plus} onClick={() => setAdding(true)}>
              Add expense
            </Button>
          </>
        }
      />
      <div className="flex flex-col gap-6">
        {exportError ? (
          <Alert tone="danger" title="Export failed" onDismiss={() => setExportError(null)}>
            {exportError}
          </Alert>
        ) : null}
        <FundHeaderCard fund={fund} summary={sheet.summary} />
        <CategorySummary fund={fund} summary={sheet.summary} activeHeadId={filter.headId} onShowEntries={(headId) => setFilter((f) => ({ ...f, headId, direction: "expense" }))} onChanged={reload} />
        <ExpenseRegister sheet={sheet} filter={filter} onFilterChange={setFilter} onAdd={() => setAdding(true)} onEdit={setEditing} onVoid={setVoiding} />
      </div>

      <TransactionModal
        open={adding || editing !== null}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
        fund={fund}
        closedMonths={closedMonths}
        projects={projects.status === "ready" ? projects.data : []}
        editing={editing}
        initialDirection={filter.direction === "income" ? "income" : "expense"}
        onSaved={(t, mode) => {
          setAdding(false);
          setEditing(null);
          const what = t.expenseNo ?? (t.direction === "income" ? "Income" : "Expense");
          toast({ tone: "success", title: mode === "added" ? `${what} added` : `${what} updated`, description: `${t.description}, ${formatTaka(t.amountPoisha)}` });
          reload();
        }}
      />
      <VoidModal
        transaction={voiding}
        onClose={() => setVoiding(null)}
        onVoided={(t) => {
          setVoiding(null);
          toast({ tone: "success", icon: Trash2, title: `${t.expenseNo ?? "Transaction"} voided`, description: `${t.description} no longer counts.` });
          reload();
        }}
      />
      <FundFormModal
        open={editingFund}
        editing={fund}
        onClose={() => setEditingFund(false)}
        onSaved={(saved) => {
          setEditingFund(false);
          toast({ tone: "success", icon: Pencil, title: "Fund saved", description: saved.name });
          reload();
        }}
      />
    </>
  );
}
