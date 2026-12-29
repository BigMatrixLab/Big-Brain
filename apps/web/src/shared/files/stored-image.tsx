"use client";

import { useRef } from "react";
import { useImageUrl, useInView } from "./use-image-url";

/** A stored picture inside text (a note). Its signed link is fetched when it nears the screen; press it to see it large. */
export function StoredImage({ fileId, alt, onOpen }: { fileId: string; alt: string; onOpen?: () => void }) {
  const box = useRef<HTMLSpanElement>(null);
  const near = useInView(box);
  const image = useImageUrl(fileId, { enabled: near });
  const picture = image.url ? (
    // eslint-disable-next-line @next/next/no-img-element -- a signed link: next/image is off (static export)
    <img src={image.url} alt={alt} decoding="async" className="bb-mdoc__img" />
  ) : (
    <span className="bb-mdoc__imgwait" data-failed={image.status === "error" || undefined} role={image.status === "error" ? "note" : undefined}>
      {image.status === "error" ? `Could not show the image "${alt}".` : null}
    </span>
  );
  return (
    <span ref={box} className="bb-mdoc__imgbox">
      {image.url && onOpen ? (
        <button type="button" className="bb-mdoc__imgopen" aria-label={`Preview ${alt}`} onClick={onOpen}>
          {picture}
        </button>
      ) : (
        picture
      )}
    </span>
  );
}
