"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SearchResult } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { serverQuery } from "./lib/global-search";

/** How long typing pauses before the server is asked. */
export const SEARCH_DEBOUNCE_MS = 250;

export type GlobalSearch =
  | { status: "idle"; results: SearchResult[]; retry: () => void }
  | { status: "loading"; results: SearchResult[]; retry: () => void }
  | { status: "ready"; results: SearchResult[]; retry: () => void }
  | { status: "error"; results: SearchResult[]; retry: () => void };

/**
 * Server results for the command menu: waits 250 ms after typing stops, asks only when the query has 2 or more
 * characters, and ignores any answer that arrives after the query changed (or the menu closed).
 */
export function useGlobalSearch(query: string): GlobalSearch {
  const q = serverQuery(query);
  const [state, setState] = useState<{ status: GlobalSearch["status"]; results: SearchResult[] }>({ status: "idle", results: [] });
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    const ticket = ++latest.current;
    if (!q) {
      setState({ status: "idle", results: [] });
      return;
    }
    setState({ status: "loading", results: [] });
    const timer = setTimeout(() => {
      api.search
        .search(q)
        .then((results) => ticket === latest.current && setState({ status: "ready", results }))
        .catch(() => ticket === latest.current && setState({ status: "error", results: [] }));
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      // A stale answer for this ticket is ignored from here on.
      if (ticket === latest.current) latest.current += 1;
    };
  }, [q, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry } as GlobalSearch;
}
