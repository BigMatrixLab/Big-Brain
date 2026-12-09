"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { PenLine, Trash2, Upload } from "lucide-react";
import { Alert, Button, EmptyState, LoadingRegion, Panel, Skeleton, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { useImageUrl } from "@/shared/files/use-image-url";
import { PageError } from "@/shell/states";
import { ConfirmModal } from "@/modules/people/components/confirm-modal";
import { SIGNATURE_TYPES, signatureFileProblem } from "../lib/signature-file";

/** Settings > Signature. Superadmins only: the section is not listed for anyone else, and the API enforces it. */
export function SignatureSection() {
  const signature = useResource(() => api.people.mySignature(), []);
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | undefined>();
  const [dragging, setDragging] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [save, saving] = useAction((file: File | null) => api.people.setMySignature(file));

  const fileId = signature.status === "ready" ? signature.data.fileId : null;
  const image = useImageUrl(fileId);

  if (signature.status === "loading") {
    return (
      <Panel title="Signature" icon={PenLine} headingLevel={3}>
        <LoadingRegion label="Loading your signature" className="flex flex-col gap-3">
          <Skeleton shape="block" height={120} width={320} />
          <Skeleton shape="block" height={44} width={180} />
        </LoadingRegion>
      </Panel>
    );
  }
  if (signature.status === "error") return <PageError error={signature.error} onRetry={signature.reload} title="Could not load your signature" />;

  const choose = async (file: File | undefined) => {
    if (!file || saving.busy) return;
    const found = signatureFileProblem(file);
    setProblem(found);
    if (found) return;
    const next = await save(file);
    if (!next) return;
    signature.setData(next);
    toast({ title: "Signature saved" });
  };

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    void choose(event.target.files?.[0]);
    event.target.value = "";
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    void choose(event.dataTransfer.files?.[0]);
  };

  const remove = async () => {
    const next = await save(null);
    if (!next) return;
    setConfirmOpen(false);
    setProblem(undefined);
    signature.setData(next);
    toast({ title: "Signature removed" });
  };

  const pick = () => input.current?.click();
  const uploadLabel = fileId ? "Replace signature" : "Upload signature";
  const shownProblem = problem ?? (saving.error && !confirmOpen ? saving.error.message : undefined);

  return (
    <Panel
      title="Signature"
      icon={PenLine}
      headingLevel={3}
      meta="Superadmins only"
      actions={
        fileId ? (
          <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setConfirmOpen(true)} disabled={saving.busy}>
            Remove signature
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4">
        <input ref={input} type="file" accept={SIGNATURE_TYPES.join(",")} onChange={onPick} className="bb-sr" tabIndex={-1} aria-label="Signature image file" />

        {shownProblem ? (
          <Alert tone="danger" title="That file did not work" urgent>
            {shownProblem}
          </Alert>
        ) : null}

        {/* A paper tile, so a dark signature stays readable in dark mode too. */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex min-h-[120px] w-full max-w-[320px] items-center justify-center rounded-card border border-dashed bg-white p-3 ${dragging ? "border-accent-text" : "border-control-border"}`}
        >
          {fileId ? (
            image.status === "error" ? (
              <Button size="sm" variant="secondary" onClick={image.retry}>
                Retry loading signature
              </Button>
            ) : image.url ? (
              // eslint-disable-next-line @next/next/no-img-element -- signed R2 link, no image optimisation (decision 0004)
              <img src={image.url} alt="Your signature" className="max-h-24 max-w-full object-contain" />
            ) : (
              <Skeleton shape="block" height={96} width={280} />
            )
          ) : (
            <EmptyState icon={PenLine} title="No signature yet" headingLevel={4}>
              Upload a PNG with a transparent background. It prints above your name on documents you sign.
            </EmptyState>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant={fileId ? "secondary" : "solid"} icon={Upload} onClick={pick} busy={saving.busy && !confirmOpen} busyLabel="Uploading...">
            {uploadLabel}
          </Button>
          <span className="type-meta text-text-muted">PNG, JPG or WebP, up to 1 MB. You can also drop a file on the box.</span>
        </div>
        <p role="status" aria-live="polite" className="bb-sr">
          {saving.busy ? "Saving your signature" : ""}
        </p>
      </div>

      <ConfirmModal
        open={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
          saving.reset();
        }}
        icon={Trash2}
        danger
        title="Remove your signature?"
        confirmLabel="Remove signature"
        busy={saving.busy}
        busyLabel="Removing..."
        error={saving.error?.message}
        onConfirm={() => void remove()}
      >
        Documents you are chosen to sign will have no signature until you upload a new one.
      </ConfirmModal>
    </Panel>
  );
}
