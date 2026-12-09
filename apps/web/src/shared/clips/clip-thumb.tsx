"use client";

import { useEffect, useRef, useState } from "react";
import { Video } from "lucide-react";
import { Skeleton, cx } from "@big-brain/ui";
import { useClipPlayback } from "./use-clip-playback";

/** A small poster picture for tables and lists. Asks for its signed link only when it scrolls into view. */
export function ClipThumb({ clipId, title, className }: { clipId: string; title: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  const { status, playback } = useClipPlayback(near ? clipId : null);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "120px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <span ref={box} className={cx("relative inline-flex h-9 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-bg text-text-muted", className)}>
      {status === "ready" && playback?.posterUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed R2 link, no image optimisation (decision 0004)
        <img src={playback.posterUrl} alt={`Poster of ${title}`} loading="lazy" className="h-full w-full object-cover" />
      ) : status === "loading" ? (
        <Skeleton shape="block" width="100%" height="100%" />
      ) : (
        <Video className="bb-ico" aria-hidden />
      )}
    </span>
  );
}
