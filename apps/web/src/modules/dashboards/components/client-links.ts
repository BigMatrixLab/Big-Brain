"use client";

import { useCallback, type MouseEvent } from "react";
import { useRouter } from "next/navigation";

/**
 * Some shared components (StatCard, NotificationFeed, ExpenseRequest, DocumentList)
 * render plain `<a href>` links. Put this on a wrapper's onClick so those links
 * navigate inside the app instead of reloading the page. Modified clicks
 * (new tab, new window) and links that already handled the click are left alone.
 */
export function useClientLinkClick(): (event: MouseEvent<HTMLElement>) => void {
  const router = useRouter();
  return useCallback(
    (event: MouseEvent<HTMLElement>) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as HTMLElement).closest("a");
      if (!anchor || anchor.target || anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href");
      if (!href || !href.startsWith("/") || href.startsWith("//")) return;
      event.preventDefault();
      router.push(href);
    },
    [router],
  );
}
