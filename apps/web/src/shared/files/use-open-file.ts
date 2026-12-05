"use client";

import { useCallback, useState } from "react";
import { useToast } from "@big-brain/ui";
import { downloadFile } from "./download-file";
import { fileKind } from "./file-kind";
import { useShowFile } from "./file-viewer-provider";

/**
 * Opens a stored file. PDFs and images show in the viewer; every other type downloads.
 * `download` always downloads. Links are short-lived, so they are fetched on click
 * (and again whenever the viewer opens or Download is pressed).
 */
export function useOpenFile() {
  const { toast } = useToast();
  const show = useShowFile();
  const [opening, setOpening] = useState<string | null>(null);

  const download = useCallback(
    async (key: string, name: string, getUrl: () => Promise<string>) => {
      setOpening(key);
      try {
        await downloadFile(name, getUrl);
      } catch (err) {
        toast({
          tone: "danger",
          title: `Could not download ${name}`,
          description: err instanceof Error && err.message ? err.message : "Check your connection and try again.",
        });
      } finally {
        setOpening(null);
      }
    },
    [toast],
  );

  const open = useCallback(
    async (key: string, name: string, getUrl: () => Promise<string>) => {
      if (show && fileKind(name) !== "other") {
        show({ name, getUrl });
        return;
      }
      await download(key, name, getUrl);
    },
    [download, show],
  );

  return { open, download, opening };
}
