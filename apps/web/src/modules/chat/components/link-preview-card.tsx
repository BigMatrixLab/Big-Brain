import { Link as LinkIcon } from "lucide-react";
import type { ChatLinkPreview } from "@big-brain/types";

/** The title and description of the first link in a message, under it. Opens the page in a new tab. */
export function LinkPreviewCard({ preview }: { preview: ChatLinkPreview }) {
  return (
    <div className="pb-1 pl-16 pr-3">
      <a
        className="flex max-w-md flex-col gap-0.5 rounded-card border border-separator border-l-2 border-l-accent bg-surface-raised p-3 no-underline hover:bg-surface-sunken"
        href={preview.url}
        target="_blank"
        rel="noopener noreferrer"
      >
        <span className="type-meta flex items-center gap-1 text-text-muted">
          <LinkIcon className="bb-ico" aria-hidden />
          {preview.siteName ?? new URL(preview.url).host}
        </span>
        <span className="type-ui line-clamp-2 text-accent-text">
          {preview.title}
          <span className="bb-sr"> (opens in a new tab)</span>
        </span>
        {preview.description && <span className="type-meta line-clamp-2 text-text-muted">{preview.description}</span>}
      </a>
    </div>
  );
}
