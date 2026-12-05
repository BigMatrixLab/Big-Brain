"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Banknote, Download, Plus, Trash2 } from "lucide-react";
import type { ExpenseCategory, FinanceTransaction, FundSheet } from "@big-brain/types";
import { categoryOfHead, formatDayKey, formatTaka } from "@big-brain/shared";
import { Alert, Button, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, PageError, PageSkeleton, RequireLevel } from "@/shell/states";
import { CategorySummary } from "../components/category-summary";
import { ExpenseRegister } from "../components/expense-register";
import { FundDetailsCard } from "../components/fund-details-card";
import { FundFormModal } from "../components/fund-form-modal";
import { TransactionModal } from "../components/transaction-modal";
import { VoidModal } from "../components/void-modal";
import { csvFileName } from "../lib/finance-view";

const FUND_TYPE: Record<string, string> = { grant: "Grant", client: "Client payment", investment: "Investment", internal: "Internal" };

/** Fund sheet (HANDOFF page 17), laid out like the finance sheet's grant template. Superadmin only. */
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
        <PageHeader title="Fund" breadcrumbs={FUND_CRUMBS} />
        <PageError error={{ code: "not_found", message: "No fund was named in the link. Open a fund from Finance." }} />
      </>
    );
  }
  if (sheet.status === "loading" && !shown) {
    return (
      <>
        <PageHeader title="Fund" breadcrumbs={FUND_CRUMBS} />
        <PageSkeleton label="Loading the fund sheet" />
      </>
    );
  }
  if (sheet.status === "error") {
    if (sheet.error.code === "forbidden") return <FundNoAccess />;
    return (
      <>
        <PageHeader title="Fund" breadcrumbs={FUND_CRUMBS} />
        <PageError error={sheet.error} onRetry={sheet.reload} title="Could not load this fund" />
      </>
    );
  }
  if (!shown) return null;
  return <Sheet sheet={shown} reload={sheet.reload} initialHead={params.get("head")} />;
}

function Sheet({ sheet, reload, initialHead }: { sheet: FundSheet; reload: () => void; initialHead: string | null }) {
  const { fund, closedMonths } = sheet;
  const { toast } = useToast();
  // "?head=" from the overview opens the register on that head's category.
  const startHead = fund.heads.find((h) => h.id === initialHead);
  const [category, setCategory] = useState<"all" | ExpenseCategory>(startHead ? categoryOfHead(startHead.name) : "all");
  const [adding, setAdding] = useState<"expense" | "income" | null>(null);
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
    <div className="bb-cq">
      <PageHeader
        title={fund.name}
        breadcrumbs={FUND_CRUMBS}
        description={`${fund.entityId === "lab" ? "Lab" : "Company"} · ${FUND_TYPE[fund.type] ?? fund.type} · ${formatDayKey(fund.startsOn)} to ${formatDayKey(fund.endsOn)} · ${fund.status === "closed" ? "Closed" : "Active"}`}
        actions={
          <>
            <Button variant="secondary" icon={Download} onClick={download} busy={exportState.busy} busyLabel="Exporting...">
              Export CSV
            </Button>
            <Button variant="secondary" icon={Banknote} onClick={() => setAdding("income")}>
              Record money received
            </Button>
            <Button variant="solid" icon={Plus} onClick={() => setAdding("expense")}>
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
        <FundDetailsCard fund={fund} transactions={sheet.transactions} onEdit={() => setEditingFund(true)} />
        <CategorySummary fund={fund} activeCategory={category} onShow={(c) => setCategory(c as "all" | ExpenseCategory)} />
        <ExpenseRegister sheet={sheet} category={category} onCategoryChange={setCategory} onAdd={(kind) => setAdding(kind)} onEdit={setEditing} onVoid={setVoiding} />
      </div>

      <TransactionModal
        open={adding !== null || editing !== null}
        initialDirection={adding ?? "expense"}
        onClose={() => {
          setAdding(null);
          setEditing(null);
        }}
        fund={fund}
        closedMonths={closedMonths}
        projects={projects.status === "ready" ? projects.data : []}
        editing={editing}
        onSaved={(t, mode) => {
          setAdding(null);
          setEditing(null);
          const label = t.expenseNo ? `${t.expenseNo} ` : "";
          toast({ tone: "success", title: mode === "added" ? `${label}${t.direction === "income" ? "Income" : "Expense"} added`.trim() : "Entry updated", description: `${t.description}, ${formatTaka(t.amountPoisha)}` });
          reload();
        }}
      />
      <VoidModal
        transaction={voiding}
        onClose={() => setVoiding(null)}
        onVoided={(t) => {
          setVoiding(null);
          toast({ tone: "success", icon: Trash2, title: "Entry voided", description: `${t.description} no longer counts.` });
          reload();
        }}
      />
      <FundFormModal
        open={editingFund}
        fund={fund}
        onClose={() => setEditingFund(false)}
        onSaved={(saved) => {
          setEditingFund(false);
          toast({ tone: "success", title: "Fund details saved", description: saved.code ? `Expense IDs use ${saved.code}.` : undefined });
          reload();
        }}
      />
    </div>
  );
}
