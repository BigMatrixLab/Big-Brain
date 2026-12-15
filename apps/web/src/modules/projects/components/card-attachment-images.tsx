"use client";

import { useRef } from "react";
import { Download, X } from "lucide-react";
import type { CardAttachment } from "@big-brain/types";
import { IconButton, formatFileSize } from "@big-brain/ui";
import { useImageUrl, useInView } from "@/shared/files/use-image-url";

export interface CardImageTileProps {
  attachment: CardAttachment;
  onOpen: () => void;
  onDownload: () => void;
  downloading: boolean;
  /** Present when the person may take the picture off the card. */
  onRemove?: () => void;
  removing: boolean;
}

/** A picture on a card: the image itself (loaded when it nears the screen), its name and size, Download and Remove. */
export function CardImageTile({ attachment: a, onOpen, onDownload, downloading, onRemove, removing }: CardImageTileProps) {
  const box = useRef<HTMLButtonElement>(null);
  const near = useInView(box);
  const image = useImageUrl(a.fileId ?? null, { enabled: near });
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-control border border-separator">
      <button
        ref={box}
        type="button"
        className="block aspect-video w-full overflow-hidden bg-surface-sunken p-0"
        aria-label={`Preview ${a.name}`}
        onClick={onOpen}
      >
        {image.url ? (
          // eslint-disable-next-line @next/next/no-img-element -- a signed URL: next/image is off (static export)
          <img src={image.url} alt={a.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : (
          <span className="block h-full w-full animate-pulse bg-surface-sunken" aria-hidden />
        )}
      </button>
      <div className="flex items-center gap-1 p-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[13px] font-medium" title={a.name}>
            {a.name}
          </span>
          <span className="type-meta truncate text-text-muted">{formatFileSize(a.sizeBytes)}</span>
        </span>
        <IconButton label={`Download ${a.name}`} tooltip="Download" icon={Download} size="sm" disabled={downloading} onClick={onDownload} />
        {onRemove ? <IconButton label={`Remove ${a.name} from this card`} tooltip="Remove from card" icon={X} size="sm" disabled={removing} onClick={onRemove} /> : null}
      </div>
    </li>
  );
}
