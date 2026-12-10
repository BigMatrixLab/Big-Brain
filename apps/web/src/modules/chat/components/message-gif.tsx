"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";

const MAX_WIDTH = 320;
const MAX_HEIGHT = 280;

/** A GIF under its message. Space is reserved from the stored size, so the log does not jump as it loads. */
export function MessageGif({ url, title, width, height }: { url: string; title: string; width?: number; height?: number }) {
  const [broken, setBroken] = useState(false);
  const scale = width && height ? Math.min(1, MAX_WIDTH / width, MAX_HEIGHT / height) : 1;
  const box = width && height ? { width: Math.round(width * scale), height: Math.round(height * scale) } : { width: 240, height: 180 };
  return (
    <div className="pb-1 pl-16 max-md:pl-12">
      {broken ? (
        <p className="bb-muted m-0 inline-flex items-center gap-1.5 text-[13px]">
          <ImageOff className="bb-ico" aria-hidden /> GIF: {title}
        </p>
      ) : (
        // A plain img keeps the animation; the address is checked against the GIF library's hosts when it is sent.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={`GIF: ${title}`}
          loading="lazy"
          width={box.width}
          height={box.height}
          style={{ maxWidth: "100%", height: "auto", aspectRatio: `${box.width} / ${box.height}` }}
          className="block rounded-card bg-surface-raised"
          onError={() => setBroken(true)}
        />
      )}
    </div>
  );
}
