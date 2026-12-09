import { useMemo, useState } from "react";
import { CircleAlert, History, RotateCcw } from "lucide-react";
import type { ProjectNote, ProjectNoteVersion } from "@big-brain/types";
import { Avatar, Button, cx, EmptyState, LoadingRegion, Modal, Skeleton, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { LazyMarkdownView } from "@/shared/markdown/markdown-view.lazy";
import { diffStats, lineDiff, type DiffLine } from "./note-diff";
import { versionTime } from "./note-meta";

const KIND_LABEL: Record<ProjectNoteVersion["kind"], string> = { created: "Created", edited: "Edited", restored: "Restored" };

const DIFF_STYLE: Record<DiffLine["kind"], { row: string; sign: string; word: string | null }> = {
  same: { row: "", sign: " ", word: null },
  added: { row: "bg-success-soft", sign: "+", word: "Added" },
  removed: { row: "bg-danger-soft", sign: "-", word: "Removed" },
};

function DiffView({ lines }: { lines: DiffLine[] }) {
  const { added, removed } = diffStats(lines);
  return (
    <div>
      <p className="type-meta mb-2 text-text-muted">
        {added === 0 && removed === 0 ? "No text changes from the version before." : `${added} ${added === 1 ? "line" : "lines"} added, ${removed} removed, compared with the version before.`}
      </p>
      <ol className="m-0 list-none overflow-hidden rounded-control border border-separator p-0 font-mono text-[0.8125rem]">
        {lines.map((l, i) => (
          <li key={i} className={cx("flex gap-2 px-2 py-0.5", DIFF_STYLE[l.kind].row)}>
            <span aria-hidden className="w-3 shrink-0 text-text-muted">{DIFF_STYLE[l.kind].sign}</span>
            <span className="sr-only">{DIFF_STYLE[l.kind].word ?? ""}</span>
            <span className="min-w-0 whitespace-pre-wrap break-words">{l.text || " "}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Version history for everyone who can read the note. Restoring is for those who can edit it. */
export function NoteHistory({ projectId, note, onClose, onRestored }: { projectId: string; note: ProjectNote; onClose: () => void; onRestored: (n: ProjectNote) => void }) {
  const { toast } = useToast();
  const history = useResource(() => api.projects.notes.history(projectId, note.id), [projectId, note.id, note.version]);
  const [chosen, setChosen] = useState<number | null>(null);
  const [view, setView] = useState<"changes" | "preview">("changes");
  const [restore, { busy, error }] = useAction((version: number) => api.projects.notes.restoreVersion(projectId, note.id, { version, expectedVersion: note.version }));

  const versions = useMemo(() => (history.status === "ready" ? [...history.data].sort((a, b) => b.version - a.version) : []), [history]);
  const current = versions.find((v) => v.version === (chosen ?? versions[0]?.version));
  const previous = current ? versions.find((v) => v.version < current.version) : undefined;
  const lines = useMemo(() => (current ? lineDiff(previous?.body ?? "", current.body) : []), [current, previous]);

  async function doRestore() {
    if (!current) return;
    const restored = await restore(current.version);
    if (!restored) return;
    toast({ title: `Restored version ${current.version}` });
    onRestored(restored);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Version history"
      icon={History}
      className="w-[min(60rem,100%)]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close history
          </Button>
          {note.canEdit && current && current.version !== note.version ? (
            <Button icon={RotateCcw} busy={busy} busyLabel="Restoring..." onClick={doRestore}>
              Restore this version
            </Button>
          ) : null}
        </>
      }
    >
      {history.status === "loading" ? (
        <LoadingRegion label="Loading history" className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={40} />
          ))}
        </LoadingRegion>
      ) : history.status === "error" ? (
        <EmptyState alert icon={CircleAlert} title="Could not load the history" headingLevel={3} action={<Button icon={RotateCcw} onClick={history.reload}>Retry</Button>}>
          {history.error.message}
        </EmptyState>
      ) : (
        <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
          <ol className="m-0 flex max-h-[50vh] list-none flex-col gap-1 overflow-y-auto p-0" aria-label="Versions, newest first">
            {versions.map((v) => (
              <li key={v.version}>
                <button
                  type="button"
                  aria-current={current?.version === v.version ? "true" : undefined}
                  onClick={() => setChosen(v.version)}
                  className={cx(
                    "flex min-h-11 w-full items-center gap-2 rounded-control px-2 py-1.5 text-left hover:bg-accent-soft aria-[current=true]:bg-accent-soft",
                  )}
                >
                  <Avatar name={v.editedBy.name} src={v.editedBy.avatarUrl} size="sm" />
                  <span className="flex min-w-0 flex-col">
                    <span className="type-ui truncate font-medium">{v.editedBy.name}</span>
                    <span className="type-meta text-text-muted">
                      {versionTime(v.editedAt)}, {KIND_LABEL[v.kind]}
                      {v.version === note.version ? ", current" : ""}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <div className="min-w-0">
            {current ? (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="type-panel-title m-0 truncate">{current.title}</h3>
                  <span className="flex gap-1" role="group" aria-label="Show">
                    {(["changes", "preview"] as const).map((v) => (
                      <Button key={v} size="sm" variant={view === v ? "default" : "ghost"} aria-pressed={view === v} onClick={() => setView(v)}>
                        {v === "changes" ? "Changes" : "Preview"}
                      </Button>
                    ))}
                  </span>
                </div>
                <div className="max-h-[50vh] overflow-y-auto">
                  {view === "changes" ? <DiffView lines={lines} /> : <LazyMarkdownView source={current.body} />}
                </div>
              </>
            ) : null}
            {error ? <p role="alert" className="type-meta mt-2 text-danger">{error.code === "conflict" ? "This note changed since you opened history. Close history and open it again." : error.message}</p> : null}
          </div>
        </div>
      )}
    </Modal>
  );
}
