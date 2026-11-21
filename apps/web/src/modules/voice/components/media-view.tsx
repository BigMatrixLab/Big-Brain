"use client";

import { useEffect, useRef } from "react";

/** A live video track in a <video>, muted (sound plays through Web Audio). */
export function MediaView({ track, stream, label, className, mirror = false }: { track?: MediaStreamTrack | null; stream?: MediaStream | null; label: string; className?: string; mirror?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const source = stream ?? (track ? new MediaStream([track]) : null);
    if (el.srcObject !== source) el.srcObject = source;
    if (source) void el.play().catch(() => undefined);
  }, [track, stream]);
  return <video ref={ref} className={className} aria-label={label} autoPlay playsInline muted style={mirror ? { transform: "scaleX(-1)" } : undefined} />;
}
