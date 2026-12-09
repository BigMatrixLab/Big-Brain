"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ImageOff, RotateCw } from "lucide-react";
import type { WorkAttachment } from "@big-brain/ui";
import { useImageUrl, useInView } from "@/shared/files/use-image-url";

const MAX_WIDTH = 360;
const MAX_HEIGHT = 300;
const UNKNOWN_BOX = { width: 240, height: 180 };

/** The size the picture is shown at: its own ratio, scaled down to fit. Space is reserved before it loads. */
export function pictureSize(width?: number, height?: number): { width: number; height: number } {
  if (!width || !height) return UNKNOWN_BOX;
  const scale = Math.min(1, MAX_WIDTH / width, MAX_HEIGHT / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** A local preview of a file that is still being sent. */
function useObjectUrl(blob: Blob | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const made = URL.createObjectURL(blob);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [blob]);
  return url;
}

export interface ChatImageProps {
  file: WorkAttachment;
  /** The message is delivered, so its stored file can be fetched. */
  settled: boolean;
  /** Opens the picture in the side drawer. */
  open?: () => void;
}

/**
 * An image in a chat message, shown as a picture (not a file card). The stored file's link is
 * fetched only once the picture nears the screen, so a long log does not spend many requests.
 */
export function ChatImage({ file, settled, open }: ChatImageProps) {
  const box = useRef<HTMLDivElement>(null);
  const nearScreen = useInView(box);
  const local = useObjectUrl(file.file);
  const remote = useImageUrl(local ? null : file.id, { enabled: nearScreen && settled });
  const [broken, setBroken] = useState(false);
  const src = local ?? remote.url;
  const failed = broken || remote.status === "error";
  const size = pictureSize(file.width, file.height);
  const style: CSSProperties = { width: size.width, height: size.height, maxWidth: "100%" };

  if (failed) {
    return (
      <div ref={box} className="bb-pic bb-pic--error" style={style} role="group" aria-label={`${file.name} could not load`}>
        <ImageOff className="bb-ico" aria-hidden />
        <span>Could not load this image</span>
        <button
          type="button"
          className="bb-link"
          onClick={() => {
            setBroken(false);
            remote.retry();
          }}
        >
          <RotateCw className="bb-ico" aria-hidden /> Retry
        </button>
      </div>
    );
  }

  const picture = src ? (
    // eslint-disable-next-line @next/next/no-img-element -- a signed or local URL: next/image is off (static export)
    <img src={src} alt={file.name} width={size.width} height={size.height} loading="lazy" decoding="async" onError={() => setBroken(true)} />
  ) : (
    <span className="bb-skel block h-full w-full" aria-hidden />
  );

  return (
    <div ref={box} className="bb-pic" style={style}>
      {open && src ? (
        <button type="button" className="bb-pic__btn" aria-label={`View ${file.name}`} onClick={open}>
          {picture}
        </button>
      ) : (
        picture
      )}
    </div>
  );
}
