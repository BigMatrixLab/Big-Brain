"use client";

import { useCallback, useState } from "react";
import { CircleAlert, RotateCcw, Upload, Video } from "lucide-react";
import type { Clip, ClipTab, ClipUsage, GifResult } from "@big-brain/types";
import { Button, EmptyState, LoadingRegion, Modal, SearchField, SegmentedControl, Skeleton, cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { ClipCard } from "./clip-card";
import { filterClips } from "./clip-format";
import { ClipUsageBar } from "./clip-usage-bar";
import { GifGrid } from "./gif-grid";
import { UploadClipDialog } from "./upload-clip-dialog";

export interface ClipsPickerProps {
  open: boolean;
  onClose(): void;
  /** Called when a clip is chosen. While its promise runs the card shows busy; the picker closes when it succeeds. */
  onPick(clip: Clip): void | Promise<void>;
  /** Default "Clips". */
  title?: string;
  /** The smaller grid, for the meeting Soundboard panel. */
  compact?: boolean;
  /** Adds a GIFs tab before the clips (named by `clipsLabel`). Used by chat. */
  gifs?: { onPick(gif: GifResult): void | Promise<void>; clipsLabel: string };
}

const TABS = [
  { value: "all", label: "All" },
  { value: "mine", label: "Mine" },
] satisfies { value: ClipTab; label: string }[];

function GridSkeleton({ compact }: { compact?: boolean }) {
  return (
    <LoadingRegion label="Loading clips" className={cx("grid gap-3", compact ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4")}>
      {Array.from({ length: compact ? 6 : 8 }, (_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton shape="block" width="100%" height={84} />
          <Skeleton width="70%" />
        </div>
      ))}
    </LoadingRegion>
  );
}

function PickerBody({ onPick, onClose, compact, onUpload }: Pick<ClipsPickerProps, "onPick" | "onClose" | "compact"> & { onUpload: (usage: ClipUsage | null) => void }) {
  const [tab, setTab] = useState<ClipTab>("all");
  const [query, setQuery] = useState("");
  const library = useResource(() => api.clips.list({ tab, q: query.trim() || undefined }), [tab, query]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; message: string } | null>(null);

  const pick = useCallback(
    async (clip: Clip) => {
      if (busyId) return;
      setBusyId(clip.id);
      setFailed(null);
      try {
        await onPick(clip);
        onClose();
      } catch (error) {
        setFailed({ id: clip.id, message: error instanceof Error && error.message ? error.message : "Could not send this clip. Try again." });
      } finally {
        setBusyId(null);
      }
    },
    [busyId, onPick, onClose],
  );

  const clips = library.status === "ready" ? filterClips(library.data.clips, tab, query) : [];
  const searching = query.trim() !== "";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl label="Show clips" options={TABS} value={tab} onValueChange={setTab} size="sm" />
        <SearchField label="Search clips" placeholder="Search by title" onSearch={setQuery} className="min-w-0 flex-1" />
      </div>

      <div className="max-h-[56dvh] min-h-[200px] overflow-y-auto max-sm:max-h-[calc(100dvh-260px)]" data-clips-scroll>
        {library.status === "loading" ? <GridSkeleton compact={compact} /> : null}
        {library.status === "error" ? (
          <EmptyState
            icon={CircleAlert}
            title="Could not load clips"
            alert
            headingLevel={3}
            action={
              <Button icon={RotateCcw} onClick={library.reload}>
                Retry
              </Button>
            }
          >
            Check your connection and try again.
          </EmptyState>
        ) : null}
        {library.status === "ready" && clips.length === 0 ? (
          searching ? (
            <EmptyState icon={Video} title="No clips match" headingLevel={3}>
              Nothing called "{query.trim()}". Try another word.
            </EmptyState>
          ) : (
            <EmptyState
              icon={Video}
              title={tab === "mine" ? "You have no clips yet" : "No clips yet"}
              headingLevel={3}
              action={
                <Button icon={Upload} onClick={() => onUpload(library.data.usage)}>
                  Upload clip
                </Button>
              }
            >
              Short MP4 clips with sound, up to 10 seconds, show up here.
            </EmptyState>
          )
        ) : null}
        {library.status === "ready" && clips.length > 0 ? (
          <ul className={cx("m-0 grid list-none gap-3 p-0", compact ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4")} aria-label="Clips">
            {clips.map((clip) => (
              <ClipCard
                key={clip.id}
                clip={clip}
                busy={busyId === clip.id}
                disabled={busyId !== null}
                error={failed?.id === clip.id ? failed.message : undefined}
                onPick={(c) => void pick(c)}
              />
            ))}
          </ul>
        ) : null}
      </div>

      {library.status === "ready" ? (
        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-separator pt-3">
          <ClipUsageBar usage={library.data.usage} className="min-w-[200px] flex-1" />
          <Button variant="secondary" icon={Upload} onClick={() => onUpload(library.data.usage)}>
            Upload clip
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The Clips library as a dialog (a sheet on phones): All or Mine, search, a grid of poster cards, and Upload clip.
 * Choosing a card calls `onPick`; the dialog closes when that succeeds and shows the error when it fails.
 */
export function ClipsPicker({ open, onClose, onPick, title = "Clips", compact, gifs }: ClipsPickerProps) {
  const [uploading, setUploading] = useState(false);
  const [kind, setKind] = useState<"gif" | "clips">("clips");
  const [usage, setUsage] = useState<ClipUsage | null>(null);

  return (
    <>
      <Modal open={open && !uploading} onClose={onClose} title={gifs ? "GIFs and memes" : title} icon={Video} className="sm:w-[720px] sm:max-w-[calc(100vw-32px)]">
        {gifs ? (
          <div className="mb-3">
            <SegmentedControl
              label="Kind of media"
              options={[
                { value: "clips", label: gifs.clipsLabel },
                { value: "gif", label: "GIFs" },
              ]}
              value={kind}
              onValueChange={setKind}
            />
          </div>
        ) : null}
        {gifs && kind === "gif" ? (
          <GifGrid onPick={gifs.onPick} onClose={onClose} />
        ) : (
          <PickerBody
            onPick={onPick}
            onClose={onClose}
            compact={compact}
            onUpload={(current) => {
              setUsage(current);
              setUploading(true);
            }}
          />
        )}
      </Modal>
      <UploadClipDialog
        open={open && uploading}
        usage={usage}
        onClose={() => setUploading(false)}
        onUploaded={() => setUploading(false)}
      />
    </>
  );
}
