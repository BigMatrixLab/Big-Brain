"use client";

import { useEffect, useState } from "react";
import type { ApiError } from "@big-brain/api-client";
import type { LibraryDocumentSummary, LibraryListQuery, LibraryPage } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";

interface More {
  /** The first page these rows follow. A new first page (new filters, reload) drops them. */
  base: LibraryPage;
  items: LibraryDocumentSummary[];
  cursor: string | null;
}

/** The library list: the first page, then more pages one "Load more" at a time. */
export function useLibraryList(query: LibraryListQuery) {
  const first = useResource(() => api.library.list(query), [query.q, query.category, query.entity, query.project, query.tag, query.expiring, query.archived]);
  const [more, setMore] = useState<More | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | undefined>();

  // A new first page starts the list over.
  useEffect(() => {
    setMore(null);
    setMoreError(undefined);
  }, [first.data]);

  const firstPage = first.status === "ready" ? first.data : null;
  const extra = more && more.base === firstPage ? more : null;
  const items = firstPage ? [...firstPage.items, ...(extra?.items ?? [])] : [];
  const cursor = firstPage ? (extra ? extra.cursor : firstPage.nextCursor) : null;

  const loadMore = async () => {
    if (!firstPage || !cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError(undefined);
    try {
      const page = await api.library.list({ ...query, cursor });
      setMore({ base: firstPage, items: [...(extra?.items ?? []), ...page.items], cursor: page.nextCursor });
    } catch (error) {
      setMoreError((error as Partial<ApiError>)?.message ?? "The server could not answer. Try again.");
    } finally {
      setLoadingMore(false);
    }
  };

  return {
    status: first.status,
    error: first.error,
    items,
    hasMore: cursor !== null,
    loadMore,
    loadingMore,
    moreError,
    reload: first.reload,
  };
}
