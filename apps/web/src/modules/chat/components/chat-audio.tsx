"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, RotateCw } from "lucide-react";
import type { WorkAttachment } from "@big-brain/ui";
import { useImageUrl, useInView } from "@/shared/files/use-image-url";

/** A voice note or audio file in a message, as a player. Its link is fetched once it nears the screen. */
export function ChatAudio({ file, settled }: { file: WorkAttachment; settled: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const near = useInView(box);
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    if (!file.file) return;
    const made = URL.createObjectURL(file.file);
    setLocal(made);
    return () => URL.revokeObjectURL(made);
  }, [file.file]);
  const remote = useImageUrl(local ? null : file.id, { enabled: near && settled });
  const src = local ?? remote.url;
  return (
    <div ref={box} className="flex max-w-[360px] flex-col gap-1 py-1">
      <span className="bb-muted inline-flex items-center gap-1.5 text-[12px]">
        <Mic className="bb-ico" aria-hidden /> {file.name}
      </span>
      {src ? (
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <audio controls preload="none" src={src} aria-label={`Play ${file.name}`} className="h-10 w-full" />
      ) : remote.status === "error" ? (
        <button type="button" className="bb-link inline-flex items-center gap-1 text-left" onClick={remote.retry}>
          <RotateCw className="bb-ico" aria-hidden /> Could not load this audio. Retry
        </button>
      ) : (
        <span className="bb-muted text-[13px]">{settled ? "Loading audio..." : "Sending..."}</span>
      )}
    </div>
  );
}
