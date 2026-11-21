"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, FileText, Printer } from "lucide-react";
import type { FinanceExportRecord, FinanceOverview, FundSheet } from "@big-brain/types";
import { dhakaDayKey } from "@big-brain/shared";
import { Button, Menu, useToast, type MenuEntry } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { downloadWorkbook } from "../lib/export-files";
import { fundWorkbook, overviewWorkbook, type Workbook } from "../lib/export-workbook";

export type ExportTarget = { kind: "fund"; sheet: FundSheet } | { kind: "overview"; overview: FinanceOverview };

export interface ExportMenuProps {
  target: ExportTarget;
  /** The fund sheet keeps its CSV export (built by the API). */
  onCsv?: () => Promise<void>;
  /** Called with a message when an export fails, for the page's alert. */
  onError: (message: string) => void;
}

function record(target: ExportTarget, format: "xlsx" | "pdf"): FinanceExportRecord {
  if (target.kind === "fund") return { kind: "fund", format, fundId: target.sheet.fund.id };
  const { entity, tag, status } = target.overview;
  return { kind: "overview", format, entity, tag, status };
}

function printUrl(target: ExportTarget): string {
  if (target.kind === "fund") return routes.financePrint({ fundId: target.sheet.fund.id }, true);
  const { entity, tag, status } = target.overview;
  return routes.financePrint({ entity, tag, status }, true);
}

/**
 * Export: Excel (.xlsx built in the browser), PDF (the print view on letterhead) and, on a fund,
 * the API's CSV. Each Excel or PDF export is recorded in the audit log first; if that fails,
 * nothing is exported. Superadmin only, like the pages that show it.
 */
export function ExportMenu({ target, onCsv, onError }: ExportMenuProps) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const what = target.kind === "fund" ? "Fund sheet" : "Finance portfolio";

  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await job();
    } finally {
      setBusy(false);
    }
  };

  const excel = () =>
    run(async () => {
      let book: Workbook;
      try {
        await api.finance.recordExport(record(target, "xlsx"));
        const today = dhakaDayKey(Date.now());
        book = target.kind === "fund" ? fundWorkbook(target.sheet, today) : overviewWorkbook(target.overview, today);
        await downloadWorkbook(book);
      } catch {
        onError("The Excel file was not made. Check your connection and try again.");
        return;
      }
      toast({ tone: "success", icon: FileSpreadsheet, title: `${what} exported`, description: `${book.fileName} is in your downloads.` });
    });

  const pdf = () => {
    // Open the tab inside the click so pop-up blockers allow it, then point it at the print view once recorded.
    const tab = window.open("", "_blank");
    void run(async () => {
      try {
        await api.finance.recordExport(record(target, "pdf"));
      } catch {
        tab?.close();
        onError("The PDF view did not open because the export could not be recorded. Try again in a moment.");
        return;
      }
      const url = printUrl(target);
      if (tab) tab.location.href = url;
      else window.location.assign(url);
    });
  };

  const items: MenuEntry[] = [
    { id: "xlsx", label: "Excel workbook", description: "The sheet's layout, with number cells", icon: FileSpreadsheet, onSelect: () => void excel() },
    { id: "pdf", label: "PDF on letterhead", description: "Opens the print view; save it as PDF", icon: Printer, onSelect: pdf },
  ];
  if (onCsv) items.push({ id: "csv", label: "CSV", description: "Plain rows for other tools", icon: FileText, onSelect: () => void run(onCsv) });

  return (
    <Menu
      label={`Export ${what.toLowerCase()}`}
      align="end"
      items={items}
      trigger={
        <Button variant="secondary" icon={Download} menu busy={busy} busyLabel="Exporting...">
          Export
        </Button>
      }
    />
  );
}
