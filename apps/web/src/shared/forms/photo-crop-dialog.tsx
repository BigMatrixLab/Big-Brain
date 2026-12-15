"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Check, Image as ImageIcon } from "lucide-react";
import { Button, Modal } from "@big-brain/ui";
import { AVATAR_PX, MAX_ZOOM, cropRect, dragView, startView, zoomView, type CropView } from "./photo-crop";

const PREVIEW = 280;
const STEP = 24;

export interface PhotoCropDialogProps {
  /** The photo the person chose. The dialog is open while this is set. */
  file: File | null;
  onCancel: () => void;
  /** The centred square, as a JPEG file ready to upload. */
  onCropped: (file: File) => void;
}

/** Lets a person place their face in the circle before the photo is saved, so it shows centred everywhere. */
export function PhotoCropDialog({ file, onCancel, onCropped }: PhotoCropDialogProps) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [view, setView] = useState<CropView | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setImage(null);
    setView(null);
    setFailed(false);
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImage(img);
      setView(startView(img.naturalWidth, img.naturalHeight));
    };
    img.onerror = () => setFailed(true);
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!image || !view || !canvas.current) return;
    const ctx = canvas.current.getContext("2d");
    if (!ctx) return;
    const r = cropRect(image.naturalWidth, image.naturalHeight, view);
    ctx.clearRect(0, 0, PREVIEW, PREVIEW);
    ctx.drawImage(image, r.sx, r.sy, r.size, r.size, 0, 0, PREVIEW, PREVIEW);
  }, [image, view]);

  const move = (dx: number, dy: number) => image && view && setView(dragView(image.naturalWidth, image.naturalHeight, view, dx, dy, PREVIEW));

  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current) return;
    move(e.clientX - drag.current.x, e.clientY - drag.current.y);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onKey = (e: KeyboardEvent) => {
    const keys: Record<string, [number, number]> = { ArrowLeft: [STEP, 0], ArrowRight: [-STEP, 0], ArrowUp: [0, STEP], ArrowDown: [0, -STEP] };
    const delta = keys[e.key];
    if (!delta) return;
    e.preventDefault();
    move(delta[0], delta[1]);
  };

  const save = () => {
    if (!image || !view || !file) return;
    setBusy(true);
    const out = document.createElement("canvas");
    out.width = out.height = AVATAR_PX;
    const r = cropRect(image.naturalWidth, image.naturalHeight, view);
    out.getContext("2d")?.drawImage(image, r.sx, r.sy, r.size, r.size, 0, 0, AVATAR_PX, AVATAR_PX);
    out.toBlob(
      (blob) => {
        setBusy(false);
        if (!blob) return setFailed(true);
        onCropped(new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "photo"}.jpg`, { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.9,
    );
  };

  return (
    <Modal
      open={file !== null}
      onClose={onCancel}
      icon={ImageIcon}
      title="Place your photo"
      className="w-[400px]!"
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="solid" icon={Check} busy={busy} busyLabel="Saving..." disabled={!image} onClick={save}>
            Use this photo
          </Button>
        </>
      }
    >
      {failed ? (
        <p role="alert" className="m-0 type-ui text-danger">
          This file could not be read as a photo. Choose a PNG, JPG or WebP image.
        </p>
      ) : (
        <div className="flex flex-col items-center gap-4">
          <div
            tabIndex={0}
            role="group"
            aria-label="Photo position. Drag, or use the arrow keys, to move the photo."
            onKeyDown={onKey}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerMove={onPointerMove}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            className="relative touch-none cursor-grab overflow-hidden rounded-full border border-separator bg-surface-sunken focus-visible:shadow-focus active:cursor-grabbing"
            style={{ width: PREVIEW, height: PREVIEW }}
          >
            <canvas ref={canvas} width={PREVIEW} height={PREVIEW} className="block" />
          </div>
          <label className="flex w-full items-center gap-3 type-ui">
            <span className="shrink-0">Zoom</span>
            <input
              type="range"
              min={1}
              max={MAX_ZOOM}
              step={0.05}
              value={view?.zoom ?? 1}
              disabled={!image}
              onChange={(e) => image && view && setView(zoomView(image.naturalWidth, image.naturalHeight, view, Number(e.target.value)))}
              className="w-full"
            />
          </label>
          <p className="bb-muted m-0 text-center type-meta">Drag the photo so your face sits in the middle of the circle.</p>
        </div>
      )}
    </Modal>
  );
}
