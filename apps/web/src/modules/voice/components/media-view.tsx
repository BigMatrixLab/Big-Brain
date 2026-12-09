"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { qualityLabel } from "../lib/media";

/**
 * A live video track in a <video>, muted (sound plays through Web Audio). `onFrameSize` hears the size of the
 * picture as it plays, and again whenever it changes (a share dropping to 720p, or back).
 */
export function MediaView({
  track,
  stream,
  label,
  className,
  mirror = false,
  onFrameSize,
}: {
  track?: MediaStreamTrack | null;
  stream?: MediaStream | null;
  label: string;
  className?: string;
  mirror?: boolean;
  onFrameSize?: (width: number, height: number) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const sizeRef = useRef(onFrameSize);
  sizeRef.current = onFrameSize;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const source = stream ?? (track ? new MediaStream([track]) : null);
    if (el.srcObject !== source) el.srcObject = source;
    if (source) void el.play().catch(() => undefined);
  }, [track, stream]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const report = () => {
      if (el.videoWidth > 0 && el.videoHeight > 0) sizeRef.current?.(el.videoWidth, el.videoHeight);
    };
    report();
    el.addEventListener("loadedmetadata", report);
    el.addEventListener("resize", report);
    return () => {
      el.removeEventListener("loadedmetadata", report);
      el.removeEventListener("resize", report);
    };
  }, []);
  return <video ref={ref} className={className} aria-label={label} autoPlay playsInline muted style={mirror ? { transform: "scaleX(-1)" } : undefined} />;
}

/** The quality word of the picture a MediaView plays ("1080p"), or null until its first frame. Pass `onSize` to it. */
export function useFrameQuality(): [string | null, (width: number, height: number) => void] {
  const [quality, setQuality] = useState<string | null>(null);
  const onSize = useCallback((width: number, height: number) => setQuality(qualityLabel(width, height)), []);
  return [quality, onSize];
}
