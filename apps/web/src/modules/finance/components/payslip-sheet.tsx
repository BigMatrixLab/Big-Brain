"use client";

import Link from "next/link";
import { Banknote, CircleDashed, FileText, Lock } from "lucide-react";
import type { Payslip } from "@big-brain/types";
import { formatDate, formatDayKey, formatTaka } from "@big-brain/shared";
import { LoadingRegion, Skeleton, SkeletonText, StatusTag } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { PageError } from "@/shell/states";
import { Sheet } from "@/shell/sheet";
import { printRoute } from "@/modules/documents/lib/documents";
import { monthLabel } from "../lib/finance-view";
import { methodLabel } from "../lib/payroll-view";

export interface PayslipSheetProps {
  /** Salary month id; null closes the sheet. */
  id: string | null;
  onClose: () => void;
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-separator py-2 last:border-b-0">
      <dt className={strong ? "font-semibold text-text" : "text-text-muted"}>{label}</dt>
      <dd className={`bb-mono m-0 tabular-nums text-text ${strong ? "font-semibold" : ""}`}>{value}</dd>
    </div>
  );
}

/** "Paid by bank transfer. Bank reference 4821", or the not-paid line. */
function paymentLine(data: Payslip): string {
  if (data.status !== "paid") return "Not paid yet. Salaries are paid in the first days of the next month.";
  const method = methodLabel(data.method);
  if (method && data.paymentNote && !data.paymentNote.toLowerCase().startsWith(method.toLowerCase())) return `${method}. ${data.paymentNote}`;
  return data.paymentNote ?? (method ? `Paid by ${method.toLowerCase()}.` : "Paid.");
}

/** One month's payslip: earnings, deductions, net and how it was paid. Private to the person. */
export function PayslipSheet({ id, onClose }: PayslipSheetProps) {
  const slip = useResource(() => (id ? api.finance.payslip(id) : Promise.resolve(null)), [id]);
  const data = slip.status === "ready" ? slip.data : null;
  const earnings = data?.lines.filter((l) => l.kind === "earning") ?? [];
  const deductions = data?.lines.filter((l) => l.kind === "deduction") ?? [];

  return (
    <Sheet open={id !== null} onClose={onClose} title={data ? `Payslip, ${monthLabel(data.month)}` : "Payslip"}>
      <div className="flex flex-col gap-5 p-4">
        {slip.status === "loading" ? (
          <LoadingRegion label="Loading payslip" className="flex flex-col gap-4">
            <Skeleton width="60%" />
            <Skeleton width={200} height={30} />
            <SkeletonText lines={["90%", "80%", "85%", "70%"]} />
          </LoadingRegion>
        ) : slip.status === "error" ? (
          <PageError error={slip.error} onRetry={slip.reload} title="Could not load this payslip" />
        ) : data ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col">
                <span className="type-ui font-semibold text-text">{data.person.name}</span>
                <span className="bb-muted type-meta">
                  {data.title ?? data.person.role.name} · {data.entityId === "lab" ? "Big-Matrix R&D Lab" : "Big-Matrix Solutions"}
                </span>
              </div>
              {data.status === "paid" ? (
                <StatusTag status="paid">{data.paidOn ? `Paid ${formatDayKey(data.paidOn)}` : "Paid"}</StatusTag>
              ) : (
                <StatusTag status="pending" icon={CircleDashed}>
                  Pending
                </StatusTag>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <span className="bb-label">Net pay</span>
              <span className="bb-amount">
                <small>৳</small>
                {formatTaka(data.netPoisha, { symbol: false })}
              </span>
            </div>
            <section aria-labelledby="payslip-earnings" className="flex flex-col">
              <h3 id="payslip-earnings" className="bb-label m-0 mb-1">
                Earnings
              </h3>
              <dl className="m-0">
                {earnings.map((l) => (
                  <Row key={l.label} label={l.label} value={formatTaka(l.amountPoisha)} />
                ))}
                <Row label="Gross" value={formatTaka(data.grossPoisha)} strong />
              </dl>
            </section>
            <section aria-labelledby="payslip-deductions" className="flex flex-col">
              <h3 id="payslip-deductions" className="bb-label m-0 mb-1">
                Deductions
              </h3>
              {deductions.length === 0 ? (
                <p className="bb-muted m-0 py-2">No deductions this month.</p>
              ) : (
                <dl className="m-0">
                  {deductions.map((l) => (
                    <Row key={l.label} label={l.label} value={formatTaka(l.amountPoisha)} />
                  ))}
                </dl>
              )}
              <dl className="m-0">
                <Row label="Total deductions" value={formatTaka(data.deductionsPoisha)} strong />
              </dl>
            </section>
            <div className="flex flex-col gap-2 rounded-control bg-surface-raised p-3">
              <span className="flex items-center gap-2 type-ui text-text">
                <Banknote className="bb-ico" aria-hidden />
                {paymentLine(data)}
              </span>
              {data.documentReference && data.documentId ? (
                <span className="flex items-center gap-2 type-ui text-text">
                  <FileText className="bb-ico" aria-hidden />
                  <span>
                    Payslip <span className="bb-mono">{data.documentReference}</span>:{" "}
                    <a className="bb-link" href={printRoute(data.documentId)} target="_blank" rel="noopener">
                      Open payslip PDF
                    </a>
                  </span>
                </span>
              ) : data.documentReference ? (
                <span className="flex items-center gap-2 type-ui text-text">
                  <FileText className="bb-ico" aria-hidden />
                  <span>
                    Payslip <span className="bb-mono">{data.documentReference}</span> is in{" "}
                    <Link className="bb-link" href={routes.myDocuments}>
                      Settings, Documents
                    </Link>
                  </span>
                </span>
              ) : null}
            </div>
            <p className="bb-muted type-meta m-0 flex items-center gap-1.5">
              <Lock className="bb-ico" aria-hidden />
              Only you and Superadmins can see your salary.
            </p>
          </>
        ) : null}
      </div>
    </Sheet>
  );
}
