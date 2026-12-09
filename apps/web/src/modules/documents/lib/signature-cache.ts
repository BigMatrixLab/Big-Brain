/** Signed file links last 5 minutes; refetch a minute before they run out. */
export const SIGNATURE_LINK_TTL_MS = 5 * 60_000;
export const SIGNATURE_REFRESH_MARGIN_MS = 60_000;

export interface SignatureLink {
  url: string;
  /** When the link stops working (ms since epoch). */
  expiresAt: number;
}

export interface SignatureCache {
  /** The link for a file id: from the cache while it is fresh, else fetched once (concurrent calls share the fetch). Null when it cannot be had. */
  get: (fileId: string) => Promise<SignatureLink | null>;
  /** A fresh link already in the cache, or null. Never fetches. */
  peek: (fileId: string) => SignatureLink | null;
}

/** Milliseconds until a link should be fetched again (at least 5 s, so a bad clock cannot spin). */
export function msUntilRefresh(link: SignatureLink, now: number): number {
  return Math.max(5_000, link.expiresAt - SIGNATURE_REFRESH_MARGIN_MS - now);
}

/** A per-session cache of signed signature links. `fetchUrl` is `api.files.url`; `now` is injectable for tests. */
export function createSignatureCache(fetchUrl: (fileId: string) => Promise<string>, now: () => number = Date.now): SignatureCache {
  const links = new Map<string, SignatureLink>();
  const inflight = new Map<string, Promise<SignatureLink | null>>();
  const fresh = (link: SignatureLink | undefined): link is SignatureLink => !!link && link.expiresAt - SIGNATURE_REFRESH_MARGIN_MS > now();

  return {
    peek: (fileId) => {
      const link = links.get(fileId);
      return fresh(link) ? link : null;
    },
    get: (fileId) => {
      const cached = links.get(fileId);
      if (fresh(cached)) return Promise.resolve(cached);
      const pending = inflight.get(fileId);
      if (pending) return pending;
      const request = fetchUrl(fileId)
        .then((url) => {
          const link = { url, expiresAt: now() + SIGNATURE_LINK_TTL_MS };
          links.set(fileId, link);
          return link;
        })
        .catch(() => null)
        .finally(() => inflight.delete(fileId));
      inflight.set(fileId, request);
      return request;
    },
  };
}
