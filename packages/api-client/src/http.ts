import { ApiError, isApiErrorBody } from "./errors";

export interface HttpOptions {
  /**
   * Where the API's `/v1/*` and `/auth/*` routes start: the app origin plus
   * `/api`, such as `https://brain.example.com/api` (docs/07-api).
   */
  baseUrl: string;
  fetch?: typeof fetch;
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * Appends a module path ("/v1/me", "/auth/sign-in") to the base URL, keeping the
 * base's own path: "https://x.test/api" + "/v1/me" is "https://x.test/api/v1/me".
 * `new URL(path, base)` alone would drop "/api" because the path starts with "/".
 */
export function apiUrl(baseUrl: string, path: string): URL {
  const base = new URL(baseUrl);
  const prefix = base.pathname.replace(/\/+$/, "");
  return new URL(`${prefix}${path.startsWith("/") ? path : `/${path}`}`, base.origin);
}

let guestToken: string | null = null;

/**
 * A guest meeting's token (decision 0021). While set, every API call carries it in X-Guest-Token and room sockets
 * add it to their address. Set by the public join page; guests have no session cookie.
 */
export function setGuestToken(token: string | null): void {
  guestToken = token;
}

export function getGuestToken(): string | null {
  return guestToken;
}

/** Calls apps/api with the session cookie and turns error responses into ApiError. */
export async function httpRequest<T>(options: HttpOptions, method: HttpMethod, path: string, body?: unknown): Promise<T> {
  const doFetch = options.fetch ?? globalThis.fetch;
  let response: Response;
  try {
    // Cast: Workers' RequestInit type has no `credentials`; browsers need it to send the session cookie.
    const init = {
      method,
      credentials: "include",
      headers: {
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(guestToken ? { "x-guest-token": guestToken } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    } as RequestInit;
    response = await doFetch(apiUrl(options.baseUrl, path), init);
  } catch {
    throw new ApiError("network_error", "Could not reach Big-Matrix Ops. Check your connection.", 0);
  }
  const data: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    if (isApiErrorBody(data)) throw ApiError.fromBody(data, response.status);
    throw new ApiError("server_error", "The server could not answer. Try again in a moment.", response.status);
  }
  return data as T;
}

/** Reports how much of an upload has gone out, 0 to 100. */
export type UploadProgress = (percent: number) => void;

/** The few XMLHttpRequest members used here (this package builds without the DOM lib). */
interface XhrLike {
  open(method: string, url: string): void;
  setRequestHeader(name: string, value: string): void;
  send(body: Blob): void;
  status: number;
  upload: { onprogress: ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null };
  onload: (() => void) | null;
  onerror: (() => void) | null;
  onabort: (() => void) | null;
}
type XhrConstructor = new () => XhrLike;
const xhrConstructor = (): XhrConstructor | undefined => (globalThis as { XMLHttpRequest?: XhrConstructor }).XMLHttpRequest;

/** Sends the bytes with XMLHttpRequest, the only browser API that reports upload progress. Resolves with the status. */
function putWithProgress(Xhr: XhrConstructor, uploadUrl: string, blob: Blob, onProgress: UploadProgress): Promise<number> {
  return new Promise((resolve, reject) => {
    const xhr = new Xhr();
    xhr.open("PUT", uploadUrl);
    xhr.setRequestHeader("content-type", blob.type || "application/octet-stream");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
    };
    xhr.onload = () => resolve(xhr.status);
    xhr.onerror = () => reject(new Error("network"));
    xhr.onabort = () => reject(new Error("aborted"));
    xhr.send(blob);
  });
}
/**
 * PUTs a Blob to a signed upload URL. No credentials: the URL's signature is the permission.
 * With `onProgress`, the upload reports its percentage as it goes (XMLHttpRequest, when the browser has it).
 */
export async function putBlob(options: Pick<HttpOptions, "fetch">, uploadUrl: string, blob: Blob, onProgress?: UploadProgress): Promise<void> {
  const doFetch = options.fetch ?? globalThis.fetch;
  const failed = () => new ApiError("network_error", "The file did not upload. Check your connection and try again.", 0);
  let status: number;
  try {
    const Xhr = xhrConstructor();
    if (onProgress && !options.fetch && Xhr) {
      onProgress(0);
      status = await putWithProgress(Xhr, uploadUrl, blob, onProgress);
    } else {
      const response = await doFetch(uploadUrl, { method: "PUT", body: blob, headers: { "content-type": blob.type || "application/octet-stream" } });
      status = response.status;
    }
  } catch {
    throw failed();
  }
  if (status < 200 || status >= 300) {
    if (status === 404) throw new ApiError("not_found", "The upload link expired. Choose the file again.", 404);
    throw failed();
  }
  onProgress?.(100);
}
/** A bound HTTP caller handed to each module's http implementation. */
export interface Http {
  /** The API origin, for opening WebSockets (`/ws/*`). */
  readonly baseUrl: string;
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body?: unknown): Promise<T>;
  patch<T>(path: string, body?: unknown): Promise<T>;
  delete<T>(path: string): Promise<T>;
  /**
   * PUTs raw bytes to a signed upload URL from the API. The signature is in the URL, so no
   * cookie is sent. Throws ApiError when the file did not arrive.
   */
  putBlob(uploadUrl: string, blob: Blob, onProgress?: UploadProgress): Promise<void>;
}

export function bindHttp(options: HttpOptions): Http {
  return {
    baseUrl: options.baseUrl,
    get: (path) => httpRequest(options, "GET", path),
    post: (path, body) => httpRequest(options, "POST", path, body),
    put: (path, body) => httpRequest(options, "PUT", path, body),
    patch: (path, body) => httpRequest(options, "PATCH", path, body),
    delete: (path) => httpRequest(options, "DELETE", path),
    putBlob: (uploadUrl, blob, onProgress) => putBlob(options, uploadUrl, blob, onProgress),
  };
}

/** Builds a query string, skipping empty values: qs({ a: 1, b: undefined }) -> "?a=1". */
export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const out = search.toString();
  return out ? `?${out}` : "";
}
