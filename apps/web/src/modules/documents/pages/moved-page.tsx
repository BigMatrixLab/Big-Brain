"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageSkeleton } from "@/shell/states";

/** The old Documents pages and where each one lives now (finance v2 plan, section 5). */
export type MovedFrom = "my-documents" | "hub" | "issue";

/** Where an old /documents/ address goes. Exported for tests. */
export function movedTarget(from: MovedFrom, query: string, isAdmin: boolean): string {
  if (from === "issue") {
    const params = new URLSearchParams(query);
    return routes.issueDocument({ draft: params.get("draft") ?? undefined, person: params.get("person") ?? undefined });
  }
  if (from === "hub" && isAdmin) return routes.people;
  return routes.myDocuments;
}

/**
 * The Documents page is gone. Old links (bookmarks, emails, notifications) land here and are sent on
 * to the new place on the client, since the static export has no server redirects.
 */
export default function MovedPage({ from }: { from: MovedFrom }) {
  const router = useRouter();
  const query = useSearchParams().toString();
  const { can } = useViewer();
  const target = movedTarget(from, query, can("admin"));
  useEffect(() => {
    router.replace(target);
  }, [router, target]);
  return <PageSkeleton label="Opening the new place for documents" />;
}
