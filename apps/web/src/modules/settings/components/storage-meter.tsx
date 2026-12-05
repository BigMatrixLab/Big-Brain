import { Archive, TriangleAlert } from "lucide-react";
import type { StorageUsage } from "@big-brain/types";
import { Panel, StatusTag, Table, type TableColumn } from "@big-brain/ui";
import { formatBytes } from "../lib/format-bytes";

/** Names for `files.owner_module` values. Unknown modules show their key, tidied. */
const MODULE_NAMES: Record<string, string> = {
  chat: "Chat",
  card: "Project cards",
  expense: "Expense receipts",
  document: "Documents",
  person_file: "People files",
  fund_call: "Funding calls",
  leave: "Leave",
  library: "Library",
};

export function moduleName(key: string): string {
  const known = MODULE_NAMES[key];
  if (known) return known;
  const words = key.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Other";
}

type ModuleRow = StorageUsage["byModule"][number];

const MODULE_COLUMNS: TableColumn<ModuleRow>[] = [
  { id: "module", header: "Module", cell: (row) => moduleName(row.module) },
  { id: "files", header: "Files", numeric: true, cell: (row) => `${row.files.toLocaleString("en-GB")} ${row.files === 1 ? "file" : "files"}` },
  { id: "size", header: "Size", numeric: true, cell: (row) => formatBytes(row.bytes) },
];

/** Used against the limit, as a labelled meter, with the by-module table under it. */
export function StorageMeter({ usage }: { usage: StorageUsage }) {
  const { totalBytes, limitBytes, warnBytes } = usage;
  const past = totalBytes > warnBytes;
  const free = Math.max(0, limitBytes - totalBytes);
  const percent = limitBytes > 0 ? Math.min(100, (totalBytes / limitBytes) * 100) : 0;
  const warnAt = limitBytes > 0 ? Math.min(100, (warnBytes / limitBytes) * 100) : 100;
  const used = `${formatBytes(totalBytes)} of ${formatBytes(limitBytes)} used`;
  const byModule = [...usage.byModule].sort((a, b) => b.bytes - a.bytes);

  return (
    <>
      <Panel title="Space used" icon={Archive} headingLevel={3} meta={`${formatBytes(free)} free`}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="m-0 text-[15px]">
              <strong className="bb-mono">{used}</strong>
            </p>
            {past ? (
              <StatusTag tone="amber" icon={TriangleAlert}>
                Past {formatBytes(warnBytes)}
              </StatusTag>
            ) : null}
          </div>
          <div className="relative">
            <div
              className="bb-progress"
              role="meter"
              aria-label="Storage used"
              aria-valuemin={0}
              aria-valuemax={limitBytes}
              aria-valuenow={Math.min(totalBytes, limitBytes)}
              aria-valuetext={`${used}, ${formatBytes(free)} free${past ? `, past the ${formatBytes(warnBytes)} warning` : ""}`}
            >
              <span style={{ width: `${percent}%`, ...(past ? { background: "var(--warning, var(--attention))", ["--tone" as string]: "var(--warning, var(--attention))" } : {}) }} />
            </div>
            {/* Where the warning starts. */}
            <span aria-hidden className="pointer-events-none absolute -top-0.5 -bottom-0.5 w-px bg-text-muted" style={{ left: `${warnAt}%` }} />
          </div>
          <p className="bb-muted m-0 text-[13px]">
            The warning starts at {formatBytes(warnBytes)}.
          </p>
        </div>
      </Panel>

      <Table caption="Storage by module" columns={MODULE_COLUMNS} rows={byModule} getRowId={(row) => row.module} clientSort={false} />
    </>
  );
}
