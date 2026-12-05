"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { FileViewer, type FileViewerTarget } from "./file-viewer";

type Show = (target: FileViewerTarget) => void;

const FileViewerContext = createContext<Show | null>(null);

/** Mount once (inside the toast provider). `useOpenFile().open` shows PDFs and images here. */
export function FileViewerProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<FileViewerTarget | null>(null);
  const [open, setOpen] = useState(false);
  const show = useCallback<Show>((next) => {
    setTarget(next);
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  const value = useMemo(() => show, [show]);
  return (
    <FileViewerContext.Provider value={value}>
      {children}
      <FileViewer target={target} open={open} onClose={close} />
    </FileViewerContext.Provider>
  );
}

/** The viewer's `show`, or null outside the provider (callers then download). */
export function useShowFile(): Show | null {
  return useContext(FileViewerContext);
}
