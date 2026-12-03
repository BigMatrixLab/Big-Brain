import {
  forwardRef,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import type { LucideIcon } from "lucide-react";
import { File as FileIcon, FileImage, FileSpreadsheet, FileText, Paperclip, RotateCcw, Trash2, Upload, X } from "lucide-react";
import { Button } from "../actions/button";
import { cx } from "../lib/cx";
import { useFieldId } from "../lib/use-id";
import { describedBy, FieldError, IconTile, type IconTone } from "./shared";

export type FileDropStatus = "ready" | "uploading" | "done" | "error";

/** One row under the drop zone. */
export interface FileDropItem {
  id: string;
  name: string;
  /** Bytes. */
  size: number;
  /** MIME type, used for the row icon. */
  type?: string;
  status: FileDropStatus;
  /** 0 to 100 while uploading. Leave it out for an indeterminate bar when the real progress is not known. */
  progress?: number;
  /** What went wrong and how to fix it. */
  error?: string;
  /** Upload failures can be retried; files we turned down cannot. */
  retryable?: boolean;
  /** The chosen file, when the row came from this component. */
  file?: File;
}

export interface FileRejection {
  file: File;
  reason: "type" | "size";
  message: string;
}

export interface FileDropProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "accept" | "multiple" | "onChange" | "title" | "children"> {
  /** Zone title ("Drop the receipt here"). */
  title?: ReactNode;
  /** Extensions (".pdf") or MIME types ("image/png", "image/*"). Empty accepts anything. */
  accept?: string[];
  /** Readable list of types ("PDF, JPG or PNG"). Built from `accept` when left out. */
  acceptLabel?: string;
  /** Largest file in bytes. */
  maxSize?: number;
  multiple?: boolean;
  /** Label for the visible browse action. */
  browseLabel?: string;
  /** Offer "Take a photo" on touch screens (receipts). */
  photo?: boolean;
  /**
   * Rows to show. Pass them to drive uploads (progress, done, failed);
   * leave out and the component lists the chosen files itself.
   */
  files?: FileDropItem[];
  /** Accepted files, after type and size checks. */
  onFiles?: (files: File[]) => void;
  /** Files turned down for type or size. They also show as error rows. */
  onReject?: (rejections: FileRejection[]) => void;
  onRemove?: (id: string) => void;
  onCancel?: (id: string) => void;
  onRetry?: (id: string) => void;
  /** Zone-level error, for example a required receipt that is missing. */
  error?: ReactNode;
  className?: string;
}

const KB = 1024;
const MB = KB * 1024;

/** "380 KB", "2.4 MB", "10 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes < KB) return `${bytes} B`;
  if (bytes < MB) return `${Math.round(bytes / KB)} KB`;
  return `${(bytes / MB).toFixed(1).replace(/\.0$/, "")} MB`;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function joinOr(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`;
}

function describeAccept(accept: string[]): string {
  const names = accept.map((a) => {
    if (a.startsWith(".")) return a.slice(1).toUpperCase().replace(/^JPEG$/, "JPG");
    if (a.endsWith("/*")) return `${a.slice(0, -2)} files`;
    return (a.split("/")[1] ?? a).toUpperCase().replace(/^JPEG$/, "JPG");
  });
  return joinOr([...new Set(names)]);
}

function matchesAccept(file: File, accept: string[]): boolean {
  if (accept.length === 0) return true;
  const ext = extensionOf(file.name);
  const mime = file.type.toLowerCase();
  return accept.some((rule) => {
    const r = rule.toLowerCase();
    if (r.startsWith(".")) return r.slice(1) === ext;
    if (r.endsWith("/*")) return mime.startsWith(r.slice(0, -1));
    return r === mime;
  });
}

function iconFor(item: FileDropItem): LucideIcon {
  const type = item.type ?? "";
  const ext = extensionOf(item.name);
  if (type.startsWith("image/") || ["jpg", "jpeg", "png", "gif", "webp", "heic"].includes(ext)) return FileImage;
  if (type.includes("spreadsheet") || type.includes("csv") || ["xlsx", "xls", "csv"].includes(ext)) return FileSpreadsheet;
  if (type === "application/pdf" || type.startsWith("text/") || ["pdf", "doc", "docx", "txt"].includes(ext)) return FileText;
  return FileIcon;
}

const toneFor: Record<FileDropStatus, IconTone> = {
  ready: "accent",
  uploading: "role-researcher",
  done: "success",
  error: "danger",
};

let counter = 0;
const nextId = () => `file-${Date.now().toString(36)}-${(counter += 1)}`;

/**
 * Drop zone with a real Browse button, type and size checks, and one row per
 * file with progress, remove, cancel and retry. The ref points at the hidden
 * file input. Spec: design/components/standard/FileDrop.
 */
export const FileDrop = forwardRef<HTMLInputElement, FileDropProps>(function FileDrop(
  {
    title = "Drop files here",
    accept = [],
    acceptLabel,
    maxSize,
    multiple = false,
    browseLabel = "Browse files",
    photo = false,
    files,
    onFiles,
    onReject,
    onRemove,
    onCancel,
    onRetry,
    error,
    disabled,
    className,
    id,
    ...inputProps
  },
  ref,
) {
  const zoneId = useFieldId(id);
  const picker = useRef<HTMLInputElement | null>(null);
  const camera = useRef<HTMLInputElement | null>(null);
  const [chosen, setChosen] = useState<FileDropItem[]>([]);
  const [rejected, setRejected] = useState<FileDropItem[]>([]);
  const [over, setOver] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const depth = useRef(0);

  const typesText = acceptLabel ?? (accept.length ? describeAccept(accept) : "Any file");
  const limitText = maxSize ? `up to ${formatFileSize(maxSize)}` : "";
  const hint = [typesText, limitText].filter(Boolean).join(", ");
  const rows = [...(files ?? chosen), ...rejected];

  const take = (list: FileList | null) => {
    if (!list || disabled) return;
    const incoming = multiple ? Array.from(list) : Array.from(list).slice(0, 1);
    const ok: File[] = [];
    const bad: FileRejection[] = [];
    for (const file of incoming) {
      if (!matchesAccept(file, accept)) {
        const ext = extensionOf(file.name).toUpperCase();
        bad.push({
          file,
          reason: "type",
          message: `${ext ? `${ext} is` : "This file type is"} not supported. Use ${typesText}.`,
        });
      } else if (maxSize && file.size > maxSize) {
        bad.push({
          file,
          reason: "size",
          message: `${formatFileSize(file.size)} is over the ${formatFileSize(maxSize)} limit. Choose a smaller file.`,
        });
      } else {
        ok.push(file);
      }
    }
    const badRows = bad.map<FileDropItem>(({ file, message }) => ({
      id: nextId(),
      name: file.name,
      size: file.size,
      type: file.type,
      status: "error",
      error: message,
      file,
    }));
    setRejected((prev) => (multiple ? [...prev, ...badRows] : badRows));
    if (ok.length && files === undefined) {
      const okRows = ok.map<FileDropItem>((file) => ({ id: nextId(), name: file.name, size: file.size, type: file.type, status: "ready", file }));
      setChosen((prev) => (multiple ? [...prev, ...okRows] : okRows));
    }
    if (ok.length) onFiles?.(ok);
    if (bad.length) onReject?.(bad);
    const parts = [
      ok.length ? `${ok.length === 1 ? ok[0]?.name : `${ok.length} files`} added.` : "",
      ...bad.map((b) => `${b.file.name} was not added. ${b.message}`),
    ];
    setAnnouncement(parts.filter(Boolean).join(" "));
  };

  const onPicked = (event: ChangeEvent<HTMLInputElement>) => {
    take(event.currentTarget.files);
    event.currentTarget.value = "";
  };

  const remove = (item: FileDropItem) => {
    if (rejected.some((r) => r.id === item.id)) {
      setRejected((prev) => prev.filter((r) => r.id !== item.id));
    } else {
      if (files === undefined) setChosen((prev) => prev.filter((c) => c.id !== item.id));
      onRemove?.(item.id);
    }
    setAnnouncement(`${item.name} removed.`);
  };

  const dragProps = {
    onDragEnter: (event: DragEvent) => {
      event.preventDefault();
      if (disabled) return;
      depth.current += 1;
      setOver(true);
    },
    onDragOver: (event: DragEvent) => {
      event.preventDefault();
      if (!disabled) event.dataTransfer.dropEffect = "copy";
    },
    onDragLeave: () => {
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setOver(false);
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      depth.current = 0;
      setOver(false);
      take(event.dataTransfer.files);
    },
  };

  const errorId = error ? `${zoneId}-error` : undefined;

  return (
    // bb-dropwrap: Standard draws the zone and the file chips as one dashed glass tray (v4/forms.css).
    <div className={cx("bb-dropwrap flex min-w-0 flex-col gap-3", className)}>
      <button
        type="button"
        id={zoneId}
        className={cx(
          "bb-drop min-w-0 cursor-pointer",
          // FUI marks drag-over and errors with these tokens; Standard styles the tray from data-over and the error line.
          over && "fui:border-accent fui:bg-accent-soft",
          Boolean(error) && !over && "fui:border-danger",
          "disabled:cursor-not-allowed disabled:opacity-(--opacity-disabled)",
        )}
        disabled={disabled}
        data-over={over || undefined}
        aria-labelledby={`${zoneId}-title ${zoneId}-browse`}
        aria-describedby={describedBy(`${zoneId}-hint`, errorId)}
        onClick={() => picker.current?.click()}
        {...dragProps}
      >
        <IconTile icon={Upload} size="lg" />
        <strong id={`${zoneId}-title`}>{title}</strong>
        <span id={`${zoneId}-hint`} className="text-[13px]">
          {hint}
        </span>
        <span id={`${zoneId}-browse`} className="bb-btn bb-btn--secondary bb-btn--sm">
          <Paperclip className="bb-ico" aria-hidden />
          {browseLabel}
        </span>
      </button>
      <input
        ref={(node) => {
          picker.current = node;
          if (typeof ref === "function") ref(node);
          else if (ref) ref.current = node;
        }}
        type="file"
        className="bb-sr"
        tabIndex={-1}
        aria-hidden
        accept={accept.join(",") || undefined}
        multiple={multiple}
        disabled={disabled}
        {...inputProps}
        onChange={onPicked}
      />
      {photo && (
        <>
          <Button
            variant="secondary"
            size="sm"
            icon={FileImage}
            className="hidden self-center pointer-coarse:inline-flex"
            disabled={disabled}
            onClick={() => camera.current?.click()}
          >
            Take a photo
          </Button>
          <input
            ref={camera}
            type="file"
            className="bb-sr"
            tabIndex={-1}
            aria-hidden
            accept="image/*"
            capture="environment"
            disabled={disabled}
            onChange={onPicked}
          />
        </>
      )}
      {error && <FieldError id={errorId}>{error}</FieldError>}
      {rows.length > 0 && (
        <ul className="m-0 flex list-none fui:flex-col gap-2 p-0" aria-label="Files">
          {rows.map((item) => (
            <FileRow
              key={item.id}
              item={item}
              canRetry={Boolean(onRetry) && item.status === "error" && item.retryable !== false && !rejected.includes(item)}
              onRemove={() => remove(item)}
              onCancel={() => (onCancel ?? onRemove)?.(item.id)}
              onRetry={() => onRetry?.(item.id)}
            />
          ))}
        </ul>
      )}
      <span className="bb-sr" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
});

function FileRow({
  item,
  canRetry,
  onRemove,
  onCancel,
  onRetry,
}: {
  item: FileDropItem;
  canRetry: boolean;
  onRemove: () => void;
  onCancel: () => void;
  onRetry: () => void;
}) {
  const known = item.progress !== undefined;
  const progress = Math.max(0, Math.min(100, Math.round(item.progress ?? 0)));
  const size = formatFileSize(item.size);
  return (
    <li className={cx("bb-receipt flex fui:w-full items-center gap-2.5", item.status === "error" && "border-danger")}>
      <IconTile icon={iconFor(item)} tone={toneFor[item.status]} size="sm" />
      <span className="min-w-0 flex-1 wrap-anywhere">
        {item.name}
        {item.status === "ready" && <small className="block">{size}</small>}
        {item.status === "uploading" && (
          <>
            <small className="block">
              {size} · uploading{known ? ` ${progress}%` : ""}
            </small>
            <span
              className="bb-progress mt-1.5 block"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={known ? progress : undefined}
              aria-label={`Uploading ${item.name}`}
            >
              <span className={known ? undefined : "motion-safe:animate-pulse"} style={{ width: known ? `${progress}%` : "100%" }} />
            </span>
          </>
        )}
        {item.status === "done" && (
          <small className="block">
            <span className="text-success">Uploaded</span> · {size}
          </small>
        )}
        {item.status === "error" && <small className="block text-danger">{item.error ?? "Upload failed. Try again."}</small>}
      </span>
      {item.status === "uploading" ? (
        <button
          type="button"
          className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm"
          aria-label={`Cancel upload of ${item.name}`}
          title="Cancel upload"
          onClick={onCancel}
        >
          <X className="bb-ico" aria-hidden />
        </button>
      ) : (
        <>
          {canRetry && (
            <Button variant="ghost" size="sm" icon={RotateCcw} onClick={onRetry}>
              Retry
            </Button>
          )}
          <button
            type="button"
            className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm"
            aria-label={`Remove ${item.name}`}
            title="Remove file"
            onClick={onRemove}
          >
            <Trash2 className="bb-ico" aria-hidden />
          </button>
        </>
      )}
    </li>
  );
}
