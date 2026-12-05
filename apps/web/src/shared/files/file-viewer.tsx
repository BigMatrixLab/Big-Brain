"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, Download, ExternalLink, FileQuestion, RotateCcw } from "lucide-react";
import { Button, EmptyState, IconButton, LoadingRegion, Modal, Skeleton, useToast } from "@big-brain/ui";
import { downloadFile } from "./download-file";
import { fileKind } from "./file-kind";

// pdf.js is large: it loads only when a PDF is opened.
const PdfPages = lazy(() => import("./pdf-pages").then((m) => ({ default: m.PdfPages })));

export interface FileViewerTarget {
  name: string;
  /** Fetches a fresh signed link; called every time the viewer opens, and again for Download. */
  getUrl: () => Promise<string>;
}

type Phase = "loading" | "ready" | "error" | "unviewable";

function message(err: unknown): string {
  return err instanceof Error && err.message ? err.message : "Check your connection and try again.";
}

/** A file in a large dialog: images and PDFs shown here, with Download and Open in new tab. */
export function FileViewer({ target, open, onClose }: { target: FileViewerTarget | null; open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const kind = target ? fileKind(target.name) : "other";
  const [url, setUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const targetRef = useRef(target);
  targetRef.current = target;

  // A fresh signed link each time the viewer opens (and on Retry).
  useEffect(() => {
    if (!open || !target) return;
    let cancelled = false;
    setUrl(null);
    setPhase("loading");
    target
      .getUrl()
      .then((next) => {
        if (cancelled) return;
        setUrl(next);
        if (kind === "other") setPhase("unviewable");
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setProblem(message(err));
        setPhase("error");
      });
    return () => {
      cancelled = true;
    };
    // `target` changes identity on each open; `attempt` is the Retry button.
  }, [open, target, attempt, kind]);

  const download = useCallback(async () => {
    const current = targetRef.current;
    if (!current) return;
    setDownloading(true);
    try {
      await downloadFile(current.name, current.getUrl);
    } catch (err) {
      toast({ tone: "danger", title: `Could not download ${current.name}`, description: message(err) });
    } finally {
      setDownloading(false);
    }
  }, [toast]);

  const ready = useCallback(() => setPhase((p) => (p === "loading" ? "ready" : p)), []);
  const unviewable = useCallback(() => setPhase("unviewable"), []);

  const name = target?.name ?? "File";
  const downloadButton = (variant: "secondary" | "default") => (
    <Button variant={variant} icon={Download} busy={downloading} busyLabel="Downloading" onClick={() => void download()}>
      Download
    </Button>
  );

  let stage;
  if (phase === "error") {
    stage = (
      <EmptyState
        icon={CircleAlert}
        alert
        title={`Could not open ${name}`}
        action={
          <Button icon={RotateCcw} onClick={() => setAttempt((n) => n + 1)}>
            Retry
          </Button>
        }
        secondaryAction={downloadButton("secondary")}
      >
        {problem}
      </EmptyState>
    );
  } else if (phase === "unviewable") {
    stage = (
      <EmptyState icon={FileQuestion} title="This file cannot be shown here" action={downloadButton("default")}>
        Download it to open it in another app.
      </EmptyState>
    );
  } else {
    stage = (
      <>
        {phase === "loading" ? (
          <LoadingRegion label={`Loading ${name}`} className="absolute inset-0 flex flex-col gap-3 p-1">
            <Skeleton shape="block" height="100%" className="min-h-0 flex-1" />
          </LoadingRegion>
        ) : null}
        {url && kind === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element -- a signed, private link; no image optimisation in a static export
          <img
            src={url}
            alt={name}
            onLoad={ready}
            onError={unviewable}
            className={phase === "ready" ? "h-full w-full object-contain" : "absolute h-px w-px opacity-0"}
          />
        ) : null}
        {url && kind === "pdf" ? (
          <div className={phase === "ready" ? "h-full" : "pointer-events-none absolute inset-0 opacity-0"}>
            <Suspense fallback={null}>
              <PdfPages url={url} onReady={ready} onError={unviewable} />
            </Suspense>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <Modal open={open} onClose={onClose} title={name} className="bb-file-viewer">
      <div className="bb-file-viewer__bar">
        {downloadButton("secondary")}
        <IconButton
          label="Open in new tab"
          icon={ExternalLink}
          variant="secondary"
          disabled={!url}
          onClick={() => {
            if (url) window.open(url, "_blank", "noopener,noreferrer");
          }}
        />
      </div>
      <div className="bb-file-viewer__stage">{stage}</div>
    </Modal>
  );
}
