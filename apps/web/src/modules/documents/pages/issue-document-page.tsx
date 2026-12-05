"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PageSkeleton } from "@/shell/states";
import { continueDraftRoute, issueRoute } from "../lib/documents";

/**
 * Issuing moved into a side sheet on the Document Hub. Older links (`/documents/issue/?draft=`) land here
 * and are sent on to the Hub with the sheet open.
 */
export default function IssueDocumentPage() {
  const router = useRouter();
  const params = useSearchParams();
  const draft = params.get("draft");
  const person = params.get("for");
  useEffect(() => {
    router.replace(draft ? continueDraftRoute(draft) : issueRoute(person ?? undefined));
  }, [router, draft, person]);
  return <PageSkeleton label="Opening Documents" />;
}
