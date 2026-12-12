"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { FileImage, PenLine, ShieldCheck, Sparkles, Trash2, Upload } from "lucide-react";
import { Alert, Button, cx, LoadingRegion, Panel, Skeleton, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { useImageUrl } from "@/shared/files/use-image-url";
import { useViewer } from "@/shared/session/viewer";
import { PageError } from "@/shell/states";
import { ConfirmModal } from "@/modules/people/components/confirm-modal";
import { SIGNATURE_TYPES, signatureFileProblem } from "../lib/signature-file";

/** Settings > Signature. Superadmins only: the section is not listed for anyone else, and the API enforces it. */
export function SignatureSection() {
  const signature = useResource(() => api.people.mySignature(), []);
  const { viewer } = useViewer();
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
        <LoadingRegion label="Loading your signature" className="bb-sig">
          <Skeleton shape="block" height={240} />
          <div className="flex flex-col gap-3">
            <Skeleton width="60%" />
            <Skeleton width="90%" />
            <Skeleton width="80%" />
            <Skeleton shape="block" height={36} width={180} />
          </div>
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
    <Panel title="Signature" icon={PenLine} headingLevel={3} meta="Superadmins only" bodyClassName="bb-sig__body">
      <input ref={input} type="file" accept={SIGNATURE_TYPES.join(",")} onChange={onPick} className="bb-sr" tabIndex={-1} aria-label="Signature image file" />

      {shownProblem ? (
        <Alert tone="danger" title="That file did not work" urgent className="mb-4">
          {shownProblem}
        </Alert>
      ) : null}

      <div className="bb-sig">
        {/* A sheet of paper showing the signature as it prints: always white, so dark ink stays readable in dark mode. */}
        <div
          className={cx("bb-sig__paper", dragging && "is-over", !fileId && "is-empty")}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <span className="bb-sig__badge">{fileId ? "Preview" : "No signature yet"}</span>
          <div className="bb-sig__ink">
            {fileId ? (
              image.status === "error" ? (
                <Button size="sm" variant="secondary" onClick={image.retry}>
                  Retry loading signature
                </Button>
              ) : image.url ? (
                // eslint-disable-next-line @next/next/no-img-element -- signed R2 link, no image optimisation (decision 0004)
                <img src={image.url} alt="Your signature" className="bb-sig__img" />
              ) : (
                <Skeleton shape="block" height={88} width={240} />
              )
            ) : (
              <button type="button" className="bb-sig__drop" onClick={pick} disabled={saving.busy}>
                <Upload className="bb-ico" aria-hidden />
                <span>
                  <b>Drop your signature here</b> or browse
                </span>
              </button>
            )}
          </div>
          <div className="bb-sig__line" aria-hidden />
          <div className="bb-sig__who">
            <span className="bb-sig__name">{viewer.name}</span>
            {viewer.title ? <span className="bb-sig__title">{viewer.title}</span> : null}
          </div>
          {dragging ? (
            <div className="bb-sig__over" aria-hidden>
              <Upload className="bb-ico" />
              {fileId ? "Drop to replace" : "Drop to upload"}
            </div>
          ) : null}
        </div>

        <div className="bb-sig__side">
          <div className="flex flex-col gap-1">
            <h4 className="bb-sig__heading">Your signature on documents</h4>
            <p className="m-0 type-meta text-text-muted">It prints above your name on every document you are chosen to sign, like the preview.</p>
          </div>
          <ul className="bb-sig__facts">
            <li>
              <FileImage className="bb-ico" aria-hidden />
              <span>
                <b>PNG, JPG or WebP</b>, up to 1 MB
              </span>
            </li>
            <li>
              <Sparkles className="bb-ico" aria-hidden />
              <span>
                <b>Best:</b> dark ink on a transparent PNG, cropped close
              </span>
            </li>
            <li>
              <ShieldCheck className="bb-ico" aria-hidden />
              <span>Only you can change or remove it</span>
            </li>
          </ul>
          <div className="bb-sig__actions">
            <Button variant={fileId ? "secondary" : "solid"} icon={Upload} onClick={pick} busy={saving.busy && !confirmOpen} busyLabel="Uploading...">
              {uploadLabel}
            </Button>
            {fileId ? (
              <Button variant="secondary" icon={Trash2} onClick={() => setConfirmOpen(true)} disabled={saving.busy}>
                Remove
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      <p role="status" aria-live="polite" className="bb-sr">
        {saving.busy ? "Saving your signature" : ""}
      </p>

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
