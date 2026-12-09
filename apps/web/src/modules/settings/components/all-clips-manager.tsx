"use client";

import { useCallback, useMemo, useState } from "react";
import { Trash2, Video } from "lucide-react";
import type { Clip, ClipLibrary } from "@big-brain/types";
import { Button, EmptyState, Panel, SearchField, Select, Table } from "@big-brain/ui";
import { formatBytes, filterManaged, usageByPerson, type OwnerFilter } from "@/shared/clips/clip-format";
import { useClipEdits } from "../lib/use-clip-edits";
import { clipColumns, deleteAction } from "./clip-columns";
import { DeleteClipsDialog } from "./delete-clips-dialog";
import type { ResourceResult } from "@/shared/data/use-resource";

/** Settings > Clips > All clips. Superadmins only (the API enforces it): search, filter, select many, delete. */
export function AllClipsManager({ library }: { library: ResourceResult<ClipLibrary> }) {
  const [owner, setOwner] = useState<OwnerFilter>("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [deleting, setDeleting] = useState<Clip[] | null>(null);
  const { setData } = library;

  const replace = useCallback(
    (clip: Clip) => {
      setData((lib) => ({ ...lib, clips: lib.clips.map((c) => (c.id === clip.id ? clip : c)) }));
    },
    [setData],
  );
  const edits = useClipEdits(replace);

  const all = library.status === "ready" ? library.data.clips : [];
  const people = useMemo(() => usageByPerson(all), [all]);
  const rows = useMemo(() => filterManaged(all, owner, query), [all, owner, query]);
  const systemCount = all.filter((c) => c.system).length;

  const summary = people.length
    ? people.map((p) => `${p.name} ${formatBytes(p.bytes)} (${p.clips})`).join(", ")
    : "Nobody has uploaded a clip yet.";

  const options = [
    { value: "all", label: "All clips" },
    { value: "system", label: `System clips (${systemCount})` },
    ...people.map((p) => ({ value: p.id, label: `${p.name} (${p.clips})` })),
  ];

  return (
    <Panel title="All clips" icon={Video} headingLevel={3} meta="Superadmins only" bodyClassName="flex flex-col gap-4">
      <p className="type-meta m-0 text-text-muted" aria-label="Storage per person">
        <span className="font-medium text-text">Storage per person:</span> {summary}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <SearchField label="Search all clips" placeholder="Search title or person" onSearch={setQuery} className="min-w-[200px] flex-1" />
        <Select label="Show" value={owner} onChange={(e) => setOwner(e.target.value as OwnerFilter)} options={options} className="min-w-[180px]" />
      </div>
      <Table
        caption="All clips"
        columns={clipColumns({ busyId: edits.busyId, rename: edits.rename, setVisibility: (c, v) => void edits.setVisibility(c, v) }, true)}
        rows={rows}
        getRowId={(c) => c.id}
        status={library.status === "loading" ? "loading" : library.status === "error" ? "error" : "ready"}
        selectable
        selectedIds={selected}
        onSelectionChange={setSelected}
        getRowLabel={(c) => `Select ${c.title}`}
        bulkActions={(rowsSelected) => (
          <Button variant="danger" icon={Trash2} onClick={() => setDeleting(rowsSelected)}>
            Delete selected ({rowsSelected.length})
          </Button>
        )}
        rowActionsAlways
        rowActions={deleteAction((c) => setDeleting([c]))}
        defaultSort={{ columnId: "date", direction: "descending" }}
        error={
          <EmptyState
            icon={Video}
            title="Could not load clips"
            alert
            headingLevel={4}
            action={
              <Button onClick={library.reload}>Retry</Button>
            }
          >
            Check your connection and try again.
          </EmptyState>
        }
        empty={
          <EmptyState icon={Video} title={query || owner !== "all" ? "No clips match" : "No clips yet"} headingLevel={4}>
            {query || owner !== "all" ? "Try another word or show all clips." : "Clips people upload show up here."}
          </EmptyState>
        }
      />
      <DeleteClipsDialog
        clips={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={(ids) => {
          setData((lib) => ({ ...lib, clips: lib.clips.filter((c) => !ids.includes(c.id)) }));
          setSelected(new Set());
          library.reload();
            }}
      />
    </Panel>
  );
}
