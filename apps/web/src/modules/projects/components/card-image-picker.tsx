"use client";

import { useEffect, useRef, useState } from "react";
import { Image as ImageIcon, X } from "lucide-react";
import { Button, IconButton } from "@big-brain/ui";
import { IMAGE_ACCEPT, imageProblem } from "@/shared/files/images";

/** The same limit as a file on the card. */
const MAX_BYTES = 25 * 1024 * 1024;

/** The pictures chosen for a card that does not exist yet. They upload when the card is added. */
export function useCardImages() {
  const [images, setImages] = useState<File[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  return {
    images,
    problem,
    add: (files: File[]) => {
      const problems = files.map((f) => imageProblem(f, MAX_BYTES));
      setProblem(problems.filter(Boolean).join(" ") || null);
      setImages((list) => [...list, ...files.filter((_, i) => !problems[i])]);
    },
    remove: (file: File) => setImages((list) => list.filter((f) => f !== file)),
    clear: () => {
      setImages([]);
      setProblem(null);
    },
  };
}

export type CardImages = ReturnType<typeof useCardImages>;

/** Add images, and a small preview of each one chosen. */
export function CardImagePicker({ images, problem, add, remove, disabled }: CardImages & { disabled: boolean }) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-2" role="group" aria-labelledby="card-form-images">
      <span id="card-form-images" className="bb-label">
        Images <span className="bb-muted font-normal normal-case">(optional)</span>
      </span>
      {images.length ? (
        <ul aria-label="Chosen images" className="m-0 grid list-none grid-cols-3 gap-2 p-0 sm:grid-cols-5">
          {images.map((file, i) => (
            <Thumb key={`${file.name}-${file.lastModified}-${i}`} file={file} onRemove={disabled ? undefined : () => remove(file)} />
          ))}
        </ul>
      ) : null}
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button size="sm" variant="secondary" icon={ImageIcon} disabled={disabled} onClick={() => picker.current?.click()}>
          Add images
        </Button>
        <span className="type-meta text-text-muted"><span className="pointer-coarse:hidden">Or paste or drop them here. </span>Up to 25 MB each.</span>
      </span>
      <input
        ref={picker}
        type="file"
        hidden
        multiple
        accept={IMAGE_ACCEPT}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) add(files);
        }}
      />
      {problem ? (
        <p className="bb-field__error m-0" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

function Thumb({ file, onRemove }: { file: File; onRemove?: () => void }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return (
    <li className="relative aspect-square overflow-hidden rounded-control border border-separator bg-surface-sunken">
      {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of the chosen file */}
      {url ? <img src={url} alt={file.name} title={file.name} className="h-full w-full object-cover" /> : null}
      {onRemove ? (
        <span className="absolute top-1 right-1 rounded-control bg-surface">
          <IconButton label={`Remove ${file.name}`} tooltip="Remove image" icon={X} size="sm" onClick={onRemove} />
        </span>
      ) : null}
    </li>
  );
}
