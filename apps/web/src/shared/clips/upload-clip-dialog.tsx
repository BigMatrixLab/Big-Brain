"use client";

import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Lock, RotateCcw, Upload, Users, Video } from "lucide-react";
import type { Clip, ClipUsage, ClipVisibility } from "@big-brain/types";
import { Alert, Button, Modal, ProgressBar, Radio, RadioGroup, Skeleton, Switch, TextField, cx, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useViewer } from "@/shared/session/viewer";
import { CLIP_TITLE_MAX, EXCEEDS_MESSAGE, clipTitleProblem, formatBytes, formatClipDuration, wouldExceed } from "./clip-format";
import { ClipUsageBar } from "./clip-usage-bar";
import { useClipFile } from "./use-clip-file";

export interface UploadClipDialogProps {
  open: boolean;
  onClose(): void;
  onUploaded(clip: Clip): void;
  /** The viewer's storage use, when known. Without it the size warning waits for the server. */
  usage: ClipUsage | null;
}

type Stage = "video" | "poster" | "create";
const STAGE_LABEL: Record<Stage, string> = { video: "Uploading the video", poster: "Uploading the poster", create: "Adding the clip" };
const STAGE_VALUE: Record<Stage, number> = { video: 25, poster: 70, create: 90 };

/** Add a clip: choose an MP4, check it in the browser, name it, choose who can find it, upload. */
export function UploadClipDialog({ open, onClose, onUploaded, usage }: UploadClipDialogProps) {
  const { can } = useViewer();
  const { toast } = useToast();
  const { chosen, reading, problem, choose, clear } = useClipFile();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState("");
  const [visibility, setVisibility] = useState<ClipVisibility>("public");
  const [system, setSystem] = useState(false);
  const [stage, setStage] = useState<Stage | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // Files already sent: a retry carries on from the failed step.
  const sent = useRef<{ video?: string; poster?: string }>({});

  useEffect(() => {
    if (open) return;
    clear();
    setTitle("");
    setVisibility("public");
    setSystem(false);
    setStage(null);
    setFailure(null);
    sent.current = {};
  }, [open, clear]);

  const suggested = chosen?.suggestedTitle;
  useEffect(() => {
    if (suggested !== undefined) setTitle(suggested);
    sent.current = {};
    setFailure(null);
  }, [suggested, chosen?.file]);

  const busy = stage !== null;
  const over = chosen && usage ? wouldExceed(usage, chosen.file.size, system) : null;
  const titleProblem = clipTitleProblem(title);

  const pick = (file: File | undefined) => {
    if (file && !busy) void choose(file);
  };
  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    pick(event.target.files?.[0]);
    event.target.value = "";
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    pick(event.dataTransfer.files?.[0]);
  };

  const upload = async () => {
    if (!chosen || busy || titleProblem || over) return;
    setFailure(null);
    try {
      if (!sent.current.video) {
        setStage("video");
        sent.current.video = (await api.clips.uploadVideo(chosen.file)).fileId;
      }
      if (chosen.info.poster && !sent.current.poster) {
        setStage("poster");
        sent.current.poster = (await api.clips.uploadPoster(chosen.info.poster)).fileId;
      }
      setStage("create");
      const clip = await api.clips.create({
        title: title.trim(),
        visibility,
        system: can("superadmin") && system ? true : undefined,
        videoFileId: sent.current.video,
        posterFileId: sent.current.poster,
        durationMs: chosen.info.durationMs,
        width: chosen.info.width,
        height: chosen.info.height,
      });
      toast({ title: "Clip added" });
      onUploaded(clip);
      onClose();
    } catch (error) {
      setFailure(error instanceof Error && error.message ? error.message : "Could not add the clip. Try again.");
    } finally {
      setStage(null);
    }
  };

  const shownProblem = problem ?? (over ? EXCEEDS_MESSAGE[over] : undefined);

  return (
    <Modal
      open={open}
      onClose={() => (busy ? undefined : onClose())}
      title="Upload clip"
      icon={Upload}
      className="sm:w-[520px] sm:max-w-[calc(100vw-32px)]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="solid" icon={Upload} onClick={() => void upload()} disabled={!chosen || !!titleProblem || !!over || reading} busy={busy} busyLabel="Adding clip...">
            Add clip
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <input ref={input} type="file" accept="video/mp4,.mp4" onChange={onPick} className="bb-sr" tabIndex={-1} aria-label="Clip file (MP4)" />

        {shownProblem ? (
          <Alert tone="danger" title={over && !problem ? "Not enough space" : "That file did not work"} urgent>
            {shownProblem}
          </Alert>
        ) : null}

        {chosen ? (
          <div className="flex flex-col gap-2">
            <div className="overflow-hidden rounded-card border border-separator bg-bg">
              {/* eslint-disable-next-line jsx-a11y/media-has-caption -- a short clip preview, no speech to caption */}
              <video src={chosen.previewUrl} controls playsInline preload="metadata" aria-label="Preview of the clip" className="mx-auto block max-h-[240px] w-full object-contain" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="type-meta min-w-0 truncate text-text-muted">
                {chosen.file.name}, {formatClipDuration(chosen.info.durationMs)}, {formatBytes(chosen.file.size)}
              </span>
              <Button size="sm" variant="ghost" onClick={() => input.current?.click()} disabled={busy}>
                Choose another file
              </Button>
            </div>
          </div>
        ) : (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cx(
              "flex min-h-[140px] flex-col items-center justify-center gap-2 rounded-card border border-dashed p-4 text-center",
              dragging ? "border-accent-text bg-accent-soft" : "border-control-border",
            )}
          >
            {reading ? (
              <div className="flex w-full flex-col items-center gap-2" role="status" aria-live="polite">
                <Skeleton shape="block" width="60%" height={64} />
                <span className="type-meta text-text-muted">Reading the clip...</span>
              </div>
            ) : (
              <>
                <Video className="bb-ico text-text-muted" aria-hidden />
                <Button variant="secondary" icon={Upload} onClick={() => input.current?.click()}>
                  Choose MP4 clip
                </Button>
                <span className="type-meta text-text-muted">MP4 with sound, 10 seconds at most, under 15 MB. You can also drop a file here.</span>
              </>
            )}
          </div>
        )}

        <TextField
          label="Title"
          value={title}
          onValueChange={setTitle}
          maxLength={CLIP_TITLE_MAX}
          showCount
          validate={clipTitleProblem}
          disabled={busy || !chosen}
        />

        <RadioGroup legend="Who can find it" value={visibility} onValueChange={(v) => setVisibility(v as ClipVisibility)} className="[&_.bb-choice]:min-h-[44px]">
          <Radio value="public" icon={Users} label="Public (everyone can find it)" disabled={busy} />
          <Radio
            value="private"
            icon={Lock}
            label="Private (only you can find it; it still plays for people you send it to)"
            disabled={busy}
          />
        </RadioGroup>

        {can("superadmin") ? (
          <Switch
            checked={system}
            onCheckedChange={setSystem}
            disabled={busy}
            label="Add as system clip (for everyone, does not use anyone's storage)"
          />
        ) : null}

        {usage ? <ClipUsageBar usage={usage} wording="you" /> : null}

        {stage ? <ProgressBar label={STAGE_LABEL[stage]} value={STAGE_VALUE[stage]} /> : null}

        {failure ? (
          <Alert
            tone="danger"
            title="The clip was not added"
            urgent
            actions={
              <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => void upload()} disabled={busy}>
                Retry
              </Button>
            }
          >
            {failure}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
