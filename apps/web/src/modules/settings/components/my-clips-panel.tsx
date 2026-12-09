"use client";

import { useCallback, useState } from "react";
import { Upload, Video } from "lucide-react";
import type { Clip, ClipLibrary } from "@big-brain/types";
import { Button, EmptyState, Panel, Table } from "@big-brain/ui";
import { ClipUsageBar } from "@/shared/clips/clip-usage-bar";
import { UploadClipDialog } from "@/shared/clips/upload-clip-dialog";
import { useClipEdits } from "../lib/use-clip-edits";
import { clipColumns, deleteAction } from "./clip-columns";
import { DeleteClipsDialog } from "./delete-clips-dialog";
import { PageError } from "@/shell/states";
import type { ResourceResult } from "@/shared/data/use-resource";

/** Settings > Clips > My clips: your clips with rename, Public or Private, Delete, your storage and Upload clip. */
export function MyClipsPanel({ library }: { library: ResourceResult<ClipLibrary> }) {
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState<Clip[] | null>(null);
  const { setData } = library;

  const replace = useCallback(
    (clip: Clip) => {
      setData((lib) => ({ ...lib, clips: lib.clips.map((c) => (c.id === clip.id ? clip : c)) }));
    },
    [setData],
  );
  const edits = useClipEdits(replace);

  if (library.status === "error") return <PageError error={library.error} onRetry={library.reload} title="Could not load your clips" />;

  const loading = library.status === "loading";
  const rows = library.status === "ready" ? library.data.clips.filter((c) => c.mine) : [];
  const upload = (
    <Button variant="solid" icon={Upload} onClick={() => setUploading(true)}>
      Upload clip
    </Button>
  );

  return (
    <Panel title="My clips" icon={Video} headingLevel={3} actions={upload} bodyClassName="flex flex-col gap-4">
      {library.status === "ready" ? <ClipUsageBar usage={library.data.usage} /> : null}
      <Table
        caption="My clips"
        columns={clipColumns({ busyId: edits.busyId, rename: edits.rename, setVisibility: (c, v) => void edits.setVisibility(c, v) }, false)}
        rows={rows}
        getRowId={(c) => c.id}
        status={loading ? "loading" : "ready"}
        rowActionsAlways
        rowActions={deleteAction((c) => setDeleting([c]))}
        defaultSort={{ columnId: "date", direction: "descending" }}
        empty={
          <EmptyState icon={Video} title="You have no clips yet" headingLevel={4} action={upload}>
            Short MP4 clips with sound, up to 10 seconds, that you can send in chat and meetings.
          </EmptyState>
        }
      />
      <UploadClipDialog
        open={uploading}
        usage={library.status === "ready" ? library.data.usage : null}
        onClose={() => setUploading(false)}
        onUploaded={() => {
          library.reload();
            }}
      />
      <DeleteClipsDialog
        clips={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={(ids) => {
          setData((lib) => ({ ...lib, clips: lib.clips.filter((c) => !ids.includes(c.id)) }));
          library.reload();
            }}
      />
    </Panel>
  );
}
