import { Check, Copy, TriangleAlert, WifiOff } from "lucide-react";
import { formatTime } from "@big-brain/shared";
import { Alert, Button, Spinner } from "@big-brain/ui";
import type { SaveStatus } from "./autosave-engine";

/** The slim status beside the title. Always an icon and words, never colour alone. Announced politely. */
export function AutosaveStatus({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
  let body: React.ReactNode = null;
  switch (status.kind) {
    case "saving":
      body = <Spinner label="Saving..." />;
      break;
    case "saved":
      body = (
        <span className="inline-flex items-center gap-1.5">
          <Check className="bb-ico text-success" aria-hidden />
          Saved {formatTime(status.at)}
        </span>
      );
      break;
    case "offline":
      body = (
        <span className="inline-flex items-center gap-1.5">
          <WifiOff className="bb-ico" aria-hidden />
          Offline. Will save when you are back
        </span>
      );
      break;
    case "error":
      body = (
        <span className="inline-flex items-center gap-1.5">
          <TriangleAlert className="bb-ico text-danger" aria-hidden />
          Not saved.
          <Button size="sm" variant="ghost" onClick={onRetry}>
            Retry
          </Button>
        </span>
      );
      break;
    case "conflict":
      body = (
        <span className="inline-flex items-center gap-1.5">
          <TriangleAlert className="bb-ico text-danger" aria-hidden />
          Not saved. This note changed
        </span>
      );
      break;
    default:
      break;
  }
  return (
    <div className="type-meta min-h-6 text-text-muted" aria-live="polite">
      {body}
    </div>
  );
}

/** Someone else saved first: autosave has stopped, the text stays in the editor. */
export function ConflictAlert({ onReload, onCopy }: { onReload: () => void; onCopy: () => void }) {
  return (
    <Alert
      tone="danger"
      urgent
      icon={TriangleAlert}
      title="This note changed since you opened it."
      actions={
        <span className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={onReload}>
            Reload note
          </Button>
          <Button size="sm" variant="secondary" icon={Copy} onClick={onCopy}>
            Copy my text
          </Button>
        </span>
      }
    >
      Autosave is paused and your text is still here. Copy it first, or reload to see the latest note (this drops your edits).
    </Alert>
  );
}

/** Text kept from an earlier session that the server does not have. */
export function RestoreAlert({ onRestore, onDiscard }: { onRestore: () => void; onDiscard: () => void }) {
  return (
    <Alert
      tone="attention"
      title="We kept your unsaved text from earlier."
      actions={
        <span className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={onRestore}>
            Restore it
          </Button>
          <Button size="sm" variant="ghost" onClick={onDiscard}>
            Discard it
          </Button>
        </span>
      }
    >
      It was saved on this device only.
    </Alert>
  );
}
