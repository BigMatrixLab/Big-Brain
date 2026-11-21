import { ReportPage } from "@big-brain/document-templates";
import type { FundReport, OverviewReport, ReportTable } from "../lib/print-view";

/** One report table: header row repeats on every printed page, total row at the foot. */
function ReportTableView({ table, caption }: { table: ReportTable; caption: string }) {
  const cellClass = (i: number) => [table.columns[i]?.numeric ? "bbrep-num" : "", table.columns[i]?.nowrap ? "bbrep-nowrap" : ""].filter(Boolean).join(" ") || undefined;
  return (
    <table className="bbrep-table">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          {table.columns.map((c, i) => (
            <th key={c.label} scope="col" className={cellClass(i)}>
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row, r) => (
          <tr key={r} className={row.struck ? "bbrep-struck" : undefined}>
            {row.cells.map((cell, i) => (
              <td key={i} className={cellClass(i)}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
        <tr className="bbrep-total">
          {table.total.map((cell, i) => (
            <td key={i} className={cellClass(i)}>
              {cell}
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

function KeyValues({ lines, numeric, label }: { lines: { label: string; value: string }[]; numeric?: boolean; label: string }) {
  return (
    <table className={numeric ? "bbrep-kv bbrep-kv--figures" : "bbrep-kv"} aria-label={label}>
      <tbody>
        {lines.map((l) => (
          <tr key={l.label}>
            <th scope="row">{l.label}</th>
            <td className={numeric && l.value.startsWith("৳") ? "bbrep-num" : undefined}>{l.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The fund sheet on its entity's letterhead, in the owner's grant tab layout. */
export function FundReportView({ report }: { report: FundReport }) {
  return (
    <ReportPage headingLevel={2} entityId={report.entityId} title={report.title} meta={[`Fund sheet · Exported ${report.exportedOn}`]}>
      <div className="bbrep-split">
        <KeyValues lines={report.details} label="Project details" />
        <KeyValues lines={report.budget} numeric label="Budget" />
      </div>
      <section className="bbrep-section">
        <h3 className="bbrep-section-title">Category summary</h3>
        <ReportTableView table={report.categories} caption="Category summary" />
      </section>
      <section className="bbrep-section">
        <h3 className="bbrep-section-title">{report.registerTitle}</h3>
        <ReportTableView table={report.register} caption={report.registerTitle} />
        {report.note ? <p className="bbrep-note">{report.note}</p> : null}
      </section>
    </ReportPage>
  );
}

/** The finance overview as the owner's Overview tab, landscape so the portfolio table fits. */
export function OverviewReportView({ report }: { report: OverviewReport }) {
  return (
    <ReportPage headingLevel={2} entityId={report.entityId} title={report.title} meta={[`Exported ${report.exportedOn}`, report.filters]} orientation="landscape">
      <div className="bbrep-figures">
        {report.figures.map((f) => (
          <div key={f.label} className="bbrep-figure">
            <p className="bbrep-figure-label">{f.label}</p>
            <p className="bbrep-figure-value">{f.value}</p>
            <p className="bbrep-figure-caption">{f.caption}</p>
          </div>
        ))}
      </div>
      <section className="bbrep-section">
        <h3 className="bbrep-section-title">Master funding portfolio</h3>
        <ReportTableView table={report.portfolio} caption="Master funding portfolio" />
      </section>
      <section className="bbrep-section">
        <h3 className="bbrep-section-title">Portfolio expense breakdown by category</h3>
        <ReportTableView table={report.breakdown} caption="Portfolio expense breakdown by category" />
      </section>
    </ReportPage>
  );
}
