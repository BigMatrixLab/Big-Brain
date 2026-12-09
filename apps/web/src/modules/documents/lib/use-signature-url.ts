"use client";

import { useEffect, useMemo, useState } from "react";
import type { DocumentSignatory } from "@big-brain/types";
import type { DocumentRenderData } from "@big-brain/document-templates";
import { api } from "@/shared/api/client";
import { createSignatureCache, msUntilRefresh } from "./signature-cache";

const cache = createSignatureCache((fileId) => api.files.url(fileId));

/** The signed link for a signature file, for code outside React (the PDF export). Null when there is none or it cannot be fetched. */
export async function resolveSignatureUrl(fileId: string | null | undefined): Promise<string | null> {
  return fileId ? ((await cache.get(fileId))?.url ?? null) : null;
}

/** The page data with the signature link filled in (waits for it). Used right before drawing the PDF. */
export async function withSignatureUrl(data: DocumentRenderData): Promise<DocumentRenderData> {
  const fileId = data.signatory?.signatureFileId;
  if (!data.signatory || !fileId) return data;
  return withUrl(data, await resolveSignatureUrl(fileId));
}

function withUrl(data: DocumentRenderData, signatureUrl: string | null): DocumentRenderData {
  if (!data.signatory) return data;
  const signatory = { ...data.signatory, signatureUrl };
  return { ...data, signatory };
}

/**
 * Resolves a signature file id to a link, cached for the session and refetched when near expiry.
 * `url` is null while loading or when there is no signature; `preparing` is true until the first answer
 * (success or failure) for this file id, so downloads can wait for it.
 */
export function useSignatureLookup(fileId: string | null | undefined): { url: string | null; preparing: boolean } {
  const [state, setState] = useState<{ id: string; url: string | null } | null>(null);

  useEffect(() => {
    if (!fileId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      void cache.get(fileId).then((link) => {
        if (cancelled) return;
        setState({ id: fileId, url: link?.url ?? null });
        if (link) timer = setTimeout(load, msUntilRefresh(link, Date.now()));
      });
    };
    load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [fileId]);

  if (!fileId) return { url: null, preparing: false };
  const peeked = cache.peek(fileId);
  if (state?.id === fileId) return { url: state.url, preparing: false };
  return { url: peeked?.url ?? null, preparing: !peeked };
}

/** `useSignatureLookup`, url only: null while loading or when there is none. */
export function useSignatureUrl(fileId: string | null | undefined): string | null {
  return useSignatureLookup(fileId).url;
}

/** The signatory as the document page wants it: with `signatureUrl` once the link is in. Null stays null. */
export function useSignedSignatory(signatory: DocumentSignatory | null | undefined): (DocumentSignatory & { signatureUrl?: string | null }) | null {
  const { url } = useSignatureLookup(signatory?.signatureFileId);
  return useMemo(() => (signatory ? { ...signatory, signatureUrl: url } : null), [signatory, url]);
}

/** Page data ready to draw, plus whether a signature is still being fetched (disable Download PDF while true). */
export function useSignedRenderData(data: DocumentRenderData): { data: DocumentRenderData; preparing: boolean } {
  const { url, preparing } = useSignatureLookup(data.signatory?.signatureFileId);
  const signed = useMemo(() => (data.signatory?.signatureFileId ? withUrl(data, url) : data), [data, url]);
  return { data: signed, preparing };
}
