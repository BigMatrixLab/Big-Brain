import type { CSSProperties, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Download, FileImage, FileSpreadsheet, FileText } from "lucide-react";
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

/** Audio files, such as a voice note. */
export function isAudio(file: WorkAttachment): boolean {
  const mime = (file.mimeType ?? "").toLowerCase();
  if (mime && mime !== "application/octet-stream") return mime.startsWith("audio/");
  return /\.(mp3|m4a|wav|ogg|oga|opus|webm|aac)$/i.test(file.name);
}

/** Pictures a browser shows everywhere: PNG, JPEG, GIF and WebP. SVG and HEIC stay file cards. */
export function isInlineImage(file: WorkAttachment): boolean {
  const mime = (file.mimeType ?? "").toLowerCase();
  if (mime && mime !== "application/octet-stream") return /^image\/(png|jpe?g|gif|webp)$/.test(mime);
  return /\.(png|jpe?g|gif|webp)$/i.test(file.name);
}

export interface MessageAttachmentsProps {
  attachments: WorkAttachment[];
  messageId: string;
  /** The message is delivered (not sending or failed): downloads are allowed. */
  settled: boolean;
  onDownload?: (messageId: string, attachment: WorkAttachment) => void;
  /** Opens a file in the side drawer (a PDF, or an image picture was clicked). */
  onOpen?: (messageId: string, attachment: WorkAttachment) => void;
  /** Which file cards open in the drawer when clicked. Others download. */
  canOpen?: (attachment: WorkAttachment) => boolean;
  /** Draws an image attachment as a picture. Without it images stay file cards. */
  renderImage?: (attachment: WorkAttachment, options: { messageId: string; settled: boolean; open?: () => void }) => ReactNode;
  /** Draws an audio attachment (a voice note) as a player. Without it audio stays a file card. */
  renderAudio?: (attachment: WorkAttachment, options: { messageId: string; settled: boolean }) => ReactNode;
}

/** Pictures first, then file cards, under a chat message. */
export function MessageAttachments({ attachments, messageId, settled, onDownload, onOpen, canOpen, renderImage, renderAudio }: MessageAttachmentsProps) {
  const images = renderImage ? attachments.filter(isInlineImage) : [];
  const sounds = renderAudio ? attachments.filter((file) => !(renderImage && isInlineImage(file)) && isAudio(file)) : [];
  const files = attachments.filter((file) => !images.includes(file) && !sounds.includes(file));
  return (
    <>
      {images.length > 0 && renderImage && (
        <div className="bb-msg__media">
          {images.map((file) => (
            <div key={file.id} className="bb-msg__pic">
              {renderImage(file, { messageId, settled, open: onOpen && settled ? () => onOpen(messageId, file) : undefined })}
            </div>
          ))}
        </div>
      )}
      {sounds.map((file) => (
        <div key={file.id} className="max-w-full">
          {renderAudio?.(file, { messageId, settled })}
        </div>
      ))}
      {files.map((file) => {
        const opens = Boolean(onOpen && settled && canOpen?.(file));
        const look = fileLook(file);
        const FileIcon = look.icon;
        return (
          <div key={file.id} className="bb-msg__file max-w-full">
            <span className="bb-icon-tile bb-icon-tile--sm" style={{ "--tone": look.tone } as CSSProperties} aria-hidden>
              <FileIcon className="bb-ico" aria-hidden />
            </span>
            <span className="min-w-0 break-all">
              {(opens || (onDownload && settled)) ? (
                <button
                  type="button"
                  className="bb-link break-all text-left"
                  onClick={() => (opens ? onOpen?.(messageId, file) : onDownload?.(messageId, file))}
                >
                  {file.name}
                </button>
              ) : (
                file.name
              )}
              <br />
              <small>
                {[file.sizeBytes !== undefined ? formatFileSize(file.sizeBytes) : null, look.type]
                  .filter(Boolean)
                  .join(" · ")}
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
      })}
    </>
  );
}
