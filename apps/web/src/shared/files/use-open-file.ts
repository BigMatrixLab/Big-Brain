"use client";

import { useCallback, useState } from "react";
import { useToast } from "@big-brain/ui";

/**
 * Opens a stored file in a new tab. The link is short-lived, so it is fetched on click.
 * The tab opens first (inside the click) so browsers do not block it, then goes to the link.
 */
export function useOpenFile() {
  const { toast } = useToast();
  const [opening, setOpening] = useState<string | null>(null);

  const open = useCallback(
    async (key: string, name: string, getUrl: () => Promise<string>) => {
      const tab = window.open("about:blank", "_blank");
      if (tab) tab.opener = null;
      setOpening(key);
      try {
        const url = await getUrl();
        if (tab) {
          tab.location.href = url;
        } else {
          const link = document.createElement("a");
          link.href = url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.click();
        }
      } catch (err) {
        tab?.close();
        toast({
          tone: "danger",
          title: `Could not open ${name}`,
          description: err instanceof Error && err.message ? err.message : "Check your connection and try again.",
        });
      } finally {
        setOpening(null);
      }
    },
    [toast],
  );

  return { open, opening };
}
