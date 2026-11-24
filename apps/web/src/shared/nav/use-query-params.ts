"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Query parameters for in-page state (open sheet, tab). Starts from the URL so
 * links like `?id=` work, keeps the value in React state, and mirrors changes
 * into the address bar with the History API. No route change happens, so the
 * static export never refetches the page and the mock keeps its data.
 */
export function useQueryParams(): [URLSearchParams, (patch: Record<string, string | null>) => void] {
  const routerParams = useSearchParams();
  const routerQuery = routerParams.toString();
  const [query, setQuery] = useState(routerQuery);

  // A real navigation (a link to this page with other parameters) wins.
  useEffect(() => setQuery(routerQuery), [routerQuery]);

  const update = useCallback((patch: Record<string, string | null>) => {
    const search = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch)) {
      if (value) search.set(key, value);
      else search.delete(key);
    }
    const next = search.toString();
    setQuery(next);
    window.history.replaceState(null, "", `${window.location.pathname}${next ? `?${next}` : ""}`);
  }, []);

  return [new URLSearchParams(query), update];
}
