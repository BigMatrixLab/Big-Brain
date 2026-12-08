"use client";

import { useState, type CSSProperties } from "react";
import { cx } from "@big-brain/ui";
import { initials } from "../lib/format";

/**
 * A round face for the voice UI (lists, the lobby, the speaker's badge, the ring card): the person's photo when they
 * have one, their initials otherwise or when the photo fails to load.
 */
export function Face({ name, src, className, style }: { name: string; src?: string | null; className?: string; style?: CSSProperties }) {
  const [failed, setFailed] = useState<string | null>(null);
  const photo = src && failed !== src ? src : null;
  return (
    <span className={cx(className, photo && "has-photo")} style={style} aria-hidden>
      {photo ? (
        <img
          src={photo}
          alt=""
          onError={() => setFailed(photo)}
          // The error can fire before hydration in the static export; catch it on mount too.
          ref={(img) => {
            if (img && img.complete && img.naturalWidth === 0) setFailed(photo);
          }}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}
