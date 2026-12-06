"use client";

import { useCallback, useState } from "react";
import { useToast } from "@big-brain/ui";
import { downloadUrl, revokeLater } from "./download";

/**
 * Saves a stored file to the device. The link is short-lived, so it is fetched on click; ask for it
 * with `{ download: true }` (for example `api.files.url(id, { download: true })`) so the browser saves
 * the file instead of showing it. `downloading` is the key of the file in progress, for busy states.
 */
export function useDownloadFile() {
  const { toast } = useToast();
  const [downloading, setDownloading] = useState<string | null>(null);

  const download = useCallback(
    async (key: string, name: string, getUrl: () => Promise<string>) => {
      setDownloading(key);
      try {
        const url = await getUrl();
        downloadUrl(url, name);
        revokeLater(url);
      } catch (err) {
        toast({
          tone: "danger",
          title: `Could not download ${name}`,
          description: err instanceof Error && err.message ? err.message : "Check your connection and try again.",
        });
      } finally {
        setDownloading(null);
      }
    },
    [toast],
  );

  return { download, downloading };
}
