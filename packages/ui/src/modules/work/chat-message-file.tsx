import type { CSSProperties } from "react";
import { Download, FileImage, FileSpreadsheet, FileText, type LucideIcon } from "lucide-react";
import { IconButton } from "../../actions/icon-button";
import { formatFileSize } from "../../controls/file-drop";
import type { WorkAttachment } from "./types";

function fileLook(file: WorkAttachment): { icon: LucideIcon; tone: string; type: string } {
  const ext = file.name.includes(".") ? (file.name.split(".").pop() ?? "").toUpperCase() : "";
  const mime = file.mimeType ?? "";
  if (/sheet|excel|csv/.test(mime) || ["CSV", "XLS", "XLSX", "ODS"].includes(ext))
    return { icon: FileSpreadsheet, tone: "var(--success)", type: ext || "Sheet" };
  if (mime.startsWith("image/") || ["PNG", "JPG", "JPEG", "GIF", "WEBP", "SVG"].includes(ext))
    return { icon: FileImage, tone: "var(--attention)", type: ext || "Image" };
  return { icon: FileText, tone: "var(--accent)", type: ext || "File" };
}

export interface ChatMessageFileProps {
  messageId: string;
  file: WorkAttachment;
  /** Delivered messages can be downloaded; sending and failed ones cannot. */
  settled: boolean;
  onDownload?: (messageId: string, attachment: WorkAttachment) => void;
  /** Clicking the file name. Defaults to `onDownload`; the icon always downloads. */
  onOpenAttachment?: (messageId: string, attachment: WorkAttachment) => void;
}

/** One attachment under a message: type tile, name, size and a download button. */
export function ChatMessageFile({ messageId, file, settled, onDownload, onOpenAttachment }: ChatMessageFileProps) {
  const look = fileLook(file);
  const FileIcon = look.icon;
  return (
    <div className="bb-msg__file max-w-full">
      <span className="bb-icon-tile bb-icon-tile--sm" style={{ "--tone": look.tone } as CSSProperties} aria-hidden>
        <FileIcon className="bb-ico" aria-hidden />
      </span>
      <span className="min-w-0 break-all">
        {onDownload && settled ? (
          <button type="button" className="bb-link break-all text-left" onClick={() => (onOpenAttachment ?? onDownload)(messageId, file)}>
            {file.name}
          </button>
        ) : (
          file.name
        )}
        <br />
        <small>
          {[file.sizeBytes !== undefined ? formatFileSize(file.sizeBytes) : null, look.type].filter(Boolean).join(" · ")}
        </small>
      </span>
      {onDownload && settled && (
        <IconButton
          label={`Download ${file.name}`}
          tooltip="Download"
          icon={Download}
          size="sm"
          onClick={() => onDownload(messageId, file)}
        />
      )}
    </div>
  );
}
