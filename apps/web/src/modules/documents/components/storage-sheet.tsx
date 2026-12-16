"use client";

import { useRef, useState } from "react";
import { Braces, FileSpreadsheet, FolderDown, HardDrive, Square, TriangleAlert } from "lucide-react";
import type { StorageUsage, StoredFile } from "@big-brain/types";
import { storedFilesCsv } from "@big-brain/api-client/modules/documents-hub";
import { Alert, Button, formatFileSize, LoadingRegion, Note, SegmentBar, Skeleton, SkeletonText, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { Sheet } from "@/shell/sheet";
import { PageError } from "@/shell/states";

// The File System Access API (Chrome and Edge on a computer). Typed here; not in every TypeScript DOM lib.
interface DirHandle {
  name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }> }>;
}
type PickerWindow = Window & { showDirectoryPicker?: (options?: { mode?: "readwrite" }) => Promise<DirHandle> };

const COLUMNS = ["path", "name", "moduleLabel", "entity", "project", "owner", "uploadedAt", "size", "sha256", "storageKey"] as const;

function save(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(bytes < 1024 ** 3 ? 2 : 1)} GB`;

/** The storage banner on the Hub: past 8 GB of the free 10 GB. Superadmin only. */
export function StorageBanner({ usage, onOpen }: { usage: StorageUsage | null; onOpen: () => void }) {
  if (!usage || usage.usedBytes < usage.warnBytes) return null;
  return (
    <Alert
      tone="attention"
      icon={TriangleAlert}
      title={`Storage is at ${gb(usage.usedBytes)} of ${gb(usage.limitBytes)}`}
      actions={
        <Button size="sm" icon={HardDrive} onClick={onOpen}>
          Storage and export
        </Button>
      }
    >
      Export the files, or archive and remove what is no longer needed, before the free storage runs out.
    </Alert>
  );
}

export function StorageSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Storage and export" className="sm:max-w-[560px]!">
      {open ? <StorageBody /> : null}
    </Sheet>
  );
}

function StorageBody() {
  const usage = useResource(() => api.documents.storage(), []);
  if (usage.status === "loading") {
    return (
      <LoadingRegion label="Loading storage" className="flex flex-col gap-4 p-4">
        <SkeletonText lines={["50%"]} />
        <Skeleton shape="block" height={160} />
      </LoadingRegion>
    );
  }
  if (usage.status === "error") return <PageError error={usage.error} onRetry={usage.reload} title="Could not load storage" />;
  const u = usage.data;
  const near = u.usedBytes >= u.warnBytes;
  return (
    <div className="flex flex-col gap-5 p-4 sm:p-5">
      <section aria-labelledby="storage-meter" className="flex flex-col gap-3">
        <h3 id="storage-meter" className="bb-section m-0">
          Storage used
        </h3>
        <SegmentBar label="All stored files" icon={HardDrive} used={u.usedBytes} total={u.limitBytes} formatValue={gb} />
        <Note tone={near ? "attention" : undefined}>
          {gb(u.usedBytes)} of the free {gb(u.limitBytes)} in {u.files.toLocaleString("en")} files.{" "}
          {near ? "Past 8 GB: export or remove files soon." : "Superadmins are told when it passes 8 GB."}
        </Note>
        <ul className="bb-sheetrows bb-sheetrows--card m-0 list-none p-0" aria-label="Storage by module">
          {u.modules.map((m) => (
            <li key={m.module} className="flex items-center gap-3 border-t border-separator py-2 first:border-t-0">
              <span className="min-w-0 flex-1 truncate type-ui">{m.label}</span>
              <span className="bb-muted type-meta">{m.files.toLocaleString("en")} files</span>
              <span className="bb-mono w-20 text-right type-ui">{formatFileSize(m.bytes)}</span>
            </li>
          ))}
        </ul>
      </section>
      <FileList />
      <ExportAll />
    </div>
  );
}

function FileList() {
  const { toast } = useToast();
  const [busy, setBusy] = useState<"csv" | "json" | null>(null);
  const download = async (kind: "csv" | "json") => {
    setBusy(kind);
    try {
      const files = await api.documents.storedFiles();
      const day = new Date().toISOString().slice(0, 10);
      if (kind === "csv") save(`big-matrix-files-${day}.csv`, "text/csv", storedFilesCsv(files as unknown as Record<string, unknown>[], COLUMNS));
      else save(`big-matrix-files-${day}.json`, "application/json", JSON.stringify(files, null, 2));
      toast({ title: "File list downloaded", description: `${files.length} files. This is recorded in the audit log.` });
    } catch (e) {
      toast({ tone: "danger", title: "Could not get the file list", description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(null);
    }
  };
  return (
    <section aria-labelledby="storage-list" className="flex flex-col gap-3 border-t border-separator pt-4">
      <h3 id="storage-list" className="bb-section m-0">
        File list
      </h3>
      <Note>Every stored file with its module, entity, project, owner, date, size, checksum and storage key. The map that makes an export usable elsewhere.</Note>
      <div className="flex flex-wrap justify-end gap-2">
        <Button icon={FileSpreadsheet} onClick={() => void download("csv")} busy={busy === "csv"} busyLabel="Preparing...">
          Download CSV
        </Button>
        <Button icon={Braces} onClick={() => void download("json")} busy={busy === "json"} busyLabel="Preparing...">
          Download JSON
        </Button>
      </div>
    </section>
  );
}

interface Progress {
  total: number;
  saved: number;
  skipped: number;
  failed: number;
  current: string;
  done: boolean;
  folder: string;
}

async function exists(dir: DirHandle, name: string): Promise<boolean> {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch {
    return false;
  }
}

/** Saves every file into readable folders (Lab/Funding/Title.pdf), one at a time. Running it again skips files already saved. */
function ExportAll() {
  const { toast } = useToast();
  const supported = typeof window !== "undefined" && typeof (window as PickerWindow).showDirectoryPicker === "function";
  const [progress, setProgress] = useState<Progress | null>(null);
  const stop = useRef(false);

  const run = async () => {
    const picker = (window as PickerWindow).showDirectoryPicker;
    if (!picker) return;
    let root: DirHandle;
    try {
      root = await picker({ mode: "readwrite" });
    } catch {
      return; // Cancelled.
    }
    let files: StoredFile[];
    try {
      files = await api.documents.storedFiles();
      await api.documents.startExport(files.length);
    } catch (e) {
      toast({ tone: "danger", title: "Could not start the export", description: e instanceof Error ? e.message : undefined });
      return;
    }
    stop.current = false;
    const state: Progress = { total: files.length, saved: 0, skipped: 0, failed: 0, current: "", done: false, folder: root.name };
    setProgress({ ...state });
    for (const file of files) {
      if (stop.current) break;
      state.current = file.path;
      setProgress({ ...state });
      try {
        const parts = file.path.split("/");
        const name = parts.pop()!;
        let dir = root;
        for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
        if (await exists(dir, name)) {
          state.skipped += 1;
          continue;
        }
        const response = await fetch(await api.documents.storedFileUrl(file.id));
        if (!response.ok) throw new Error(String(response.status));
        const handle = await dir.getFileHandle(name, { create: true });
        const writable = await handle.createWritable();
        await writable.write(await response.blob());
        await writable.close();
        state.saved += 1;
      } catch {
        state.failed += 1;
      }
    }
    state.done = true;
    state.current = "";
    setProgress({ ...state });
  };

  const left = progress ? progress.total - progress.saved - progress.skipped - progress.failed : 0;
  return (
    <section aria-labelledby="storage-export" className="flex flex-col gap-3 border-t border-separator pt-4">
      <h3 id="storage-export" className="bb-section m-0">
        Export all files
      </h3>
      <Note>Pick a folder and every file is saved into readable folders, such as Lab/Funding/Title.pdf. Running it again skips files already saved. Each export is recorded in the audit log.</Note>
      {!supported ? <Note tone="attention">Export works in Chrome or Edge on a computer. Download the file list here, or copy the storage bucket with rclone (docs/13-operations).</Note> : null}
      {progress ? (
        <div className="flex flex-col gap-2" role="status" aria-live="polite">
          <SegmentBar label={progress.done ? `Done, into ${progress.folder}` : `Saving into ${progress.folder}`} icon={FolderDown} used={progress.saved + progress.skipped + progress.failed} total={Math.max(1, progress.total)} formatValue={(n) => `${n} files`} />
          <Note tone={progress.failed ? "attention" : undefined}>
            {progress.saved} saved, {progress.skipped} already there{progress.failed ? `, ${progress.failed} could not be saved (not in storage)` : ""}
            {progress.done ? "." : `, ${left} to go.`}
          </Note>
          {!progress.done && progress.current ? <span className="bb-muted truncate type-meta">{progress.current}</span> : null}
        </div>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="solid" icon={FolderDown} onClick={() => void run()} disabled={!supported || (progress !== null && !progress.done)}>
          {progress?.done ? "Export again" : "Choose a folder and export"}
        </Button>
        {progress && !progress.done ? (
          <Button icon={Square} onClick={() => (stop.current = true)}>
            Stop
          </Button>
        ) : null}
      </div>
    </section>
  );
}
