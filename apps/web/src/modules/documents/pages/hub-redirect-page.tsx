"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { routes } from "@/shared/nav/routes";
import { PageSkeleton } from "@/shell/states";

/** The Hub moved to /documents/. Old links (/documents/hub/?open=...) keep their filters and open item. */
export default function HubRedirectPage() {
  const router = useRouter();
  const query = useSearchParams().toString();
  useEffect(() => {
    router.replace(`${routes.documentHub}${query ? `?${query}` : ""}`);
  }, [router, query]);
  return <PageSkeleton label="Opening Documents" />;
}
