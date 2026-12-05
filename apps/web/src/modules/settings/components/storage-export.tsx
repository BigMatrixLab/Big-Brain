import { useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Download, FileSpreadsheet, FolderOpen } from "lucide-react";
import { Alert, Button, Panel, ProgressBar, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { manifestFileName, manifestToCsv, manifestToJson } from "../lib/manifest-file";
import { canExportFiles, FetchStatusError, readManifest, runExport, type DirHandleLike, type ExportProgress, type ExportSummary } from "../lib/storage-export";

const SHOWN_FAILURES = 50;
const number = (n: number) => n.toLocaleString("en-GB");

/** Saves text through a temporary link. */
function saveText(text: string, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function fetchBlob(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) throw new FetchStatusError(response.status);
  return response.blob();
}

type PickerWindow = Window & { showDirectoryPicker?: (options?: { mode?: "read" | "readwrite" }) => Promise<DirHandleLike> };

type Task =
  | { kind: "idle" }
  | { kind: "list"; format: "csv" | "json"; rowsRead: number }
  | { kind: "export"; progress: ExportProgress | null }
  | { kind: "done"; summary: ExportSummary };

/** "Download file list" (CSV or JSON) and "Export all files" (Chrome or Edge on a computer). */
export function StorageExport() {
  const { toast } = useToast();
  const [task, setTask] = useState<Task>({ kind: "idle" });
  const [supported, setSupported] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    setSupported(canExportFiles(window));
    return () => abort.current?.abort();
  }, []);

  const busy = task.kind === "list" || task.kind === "export";

  const downloadList = async (format: "csv" | "json") => {
    setError(null);
    setTask({ kind: "list", format, rowsRead: 0 });
    try {
      const { rows } = await readManifest((cursor) => api.storage.manifest(cursor), { onPage: (rowsRead) => setTask({ kind: "list", format, rowsRead }) });
      const name = manifestFileName(format);
      if (format === "csv") saveText(manifestToCsv(rows), name, "text/csv;charset=utf-8");
      else saveText(manifestToJson(rows), name, "application/json");
      await api.storage.logEvent({ kind: "list_downloaded", fileCount: rows.length });
      toast({ title: "File list saved", description: `${name} has ${number(rows.length)} files.` });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Try again in a moment.");
    } finally {
      setTask({ kind: "idle" });
    }
  };

  const exportFiles = async () => {
    const picker = (window as PickerWindow).showDirectoryPicker;
    if (!picker) return;
    setError(null);
    let root: DirHandleLike;
    try {
      root = await picker.call(window, { mode: "readwrite" });
    } catch (e) {
      // Closing the picker is not an error.
      if (!(e instanceof DOMException && e.name === "AbortError")) setError("Could not open that folder. Choose another folder.");
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    setTask({ kind: "export", progress: null });
    try {
      const summary = await runExport({
        root,
        signal: controller.signal,
        getPage: (cursor) => api.storage.manifest(cursor),
        getUrls: (ids) => api.storage.urls(ids),
        fetchFile: fetchBlob,
        onProgress: (progress) => setTask({ kind: "export", progress }),
        onListRead: (total) => api.storage.logEvent({ kind: "export_started", fileCount: total }),
      });
      setTask({ kind: "done", summary });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The export stopped. Try again.");
      setTask({ kind: "idle" });
    } finally {
      abort.current = null;
    }
  };

  const progress = task.kind === "export" ? task.progress : null;

  return (
    <Panel title="Back up your files" icon={FolderOpen} headingLevel={3}>
      <div className="flex flex-col gap-4">
        <p className="bb-muted m-0 text-[13px]">
          The file list is a map of every stored file. An export saves each file into readable folders on this computer, one at a time. Running it again skips files already saved.
        </p>

        <div className="flex flex-wrap gap-2">
          <Button icon={FileSpreadsheet} disabled={busy} busy={task.kind === "list" && task.format === "csv"} busyLabel="Reading the file list..." onClick={() => void downloadList("csv")}>
            Download file list (CSV)
          </Button>
          <Button variant="secondary" icon={Download} disabled={busy} busy={task.kind === "list" && task.format === "json"} busyLabel="Reading the file list..." onClick={() => void downloadList("json")}>
            Download file list (JSON)
          </Button>
          {supported ? (
            <Button variant="secondary" icon={FolderOpen} disabled={busy} onClick={() => void exportFiles()}>
              Export all files
            </Button>
          ) : null}
        </div>
        {task.kind === "list" && task.rowsRead > 0 ? (
          <p role="status" className="bb-muted m-0 text-[13px]">
            Reading the file list: {number(task.rowsRead)} files so far.
          </p>
        ) : null}

        {supported === false ? <p className="m-0 text-[13px]">Use Chrome or Edge on a computer to export files. You can still download the file list.</p> : null}

        {error ? (
          <Alert tone="danger" title="That did not work" titleAs="h4" urgent>
            {error}
          </Alert>
        ) : null}

        {task.kind === "export" ? (
          <ExportProgressView progress={progress} onCancel={() => abort.current?.abort()} />
        ) : null}
        {task.kind === "done" ? <ExportResult summary={task.summary} onClose={() => setTask({ kind: "idle" })} /> : null}
      </div>
    </Panel>
  );
}

function ExportProgressView({ progress, onCancel }: { progress: ExportProgress | null; onCancel: () => void }) {
  if (!progress || progress.phase === "reading") {
    return (
      <ProgressBar
        label={progress ? `Reading the file list: ${number(progress.rowsRead)} files so far` : "Reading the file list"}
        onCancel={onCancel}
        cancelLabel="Cancel export"
      />
    );
  }
  const finished = progress.done;
  const label = `Saving ${number(Math.min(progress.total, finished + (finished < progress.total ? 1 : 0)))} of ${number(progress.total)} files`;
  return (
    <div className="flex flex-col gap-2">
      <ProgressBar label={label} value={progress.total > 0 ? (finished / progress.total) * 100 : 100} onCancel={onCancel} cancelLabel="Cancel export" hint={<span className="bb-mono break-all">{progress.currentPath || "Finishing"}</span>} />
      <p role="status" className="bb-sr">
        {finished === progress.total ? "Export finished" : ""}
      </p>
    </div>
  );
}

function ExportResult({ summary, onClose }: { summary: ExportSummary; onClose: () => void }) {
  const problems = summary.failed.length;
  const title = summary.cancelled ? "Export cancelled" : problems > 0 ? "Export finished with errors" : "Export finished";
  const shown = summary.failed.slice(0, SHOWN_FAILURES);
  const more = summary.failed.length - shown.length;
  return (
    <Alert tone={problems > 0 ? "attention" : "success"} icon={problems > 0 ? CircleAlert : CircleCheck} title={title} titleAs="h4" actions={<Button size="sm" variant="secondary" onClick={onClose}>Close summary</Button>}>
      <p className="m-0">
        {number(summary.saved)} saved, {number(summary.skipped)} skipped (already there), {number(problems)} failed
        {summary.cancelled ? `, ${number(summary.total - summary.saved - summary.skipped - problems)} not started` : ""}.
      </p>
      {problems > 0 ? (
        <>
          <ul className="bb-mono m-0 mt-2 flex max-h-56 list-none flex-col gap-1 overflow-auto p-0 text-[12px]">
            {shown.map((f) => (
              <li key={f.path} className="break-all">
                {f.path}: {f.reason}
              </li>
            ))}
          </ul>
          {more > 0 ? <p className="m-0 mt-1">and {number(more)} more</p> : null}
        </>
      ) : null}
    </Alert>
  );
}
