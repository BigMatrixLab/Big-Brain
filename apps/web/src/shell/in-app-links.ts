"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Shared components in @big-brain/ui render plain `<a href>` links (they do
 * not know about Next.js). This turns a plain left click on an internal link
 * into client-side navigation, so the shell and loaded data stay in place.
 * Next's own <Link> already prevents the default and is left alone, as are
 * modified clicks, `target`, `download` and links to other origins.
 */
export function useInAppLinks(): void {
  const router = useRouter();
  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a");
      if (!anchor || anchor.target || anchor.hasAttribute("download") || anchor.dataset.reload !== undefined) return;
      const href = anchor.getAttribute("href");
      if (!href || !href.startsWith("/") || href.startsWith("//")) return;
      event.preventDefault();
      router.push(href);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [router]);
}
