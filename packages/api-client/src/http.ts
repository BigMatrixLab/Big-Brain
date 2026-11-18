import { ApiError, isApiErrorBody } from "./errors";

export interface HttpOptions {
  baseUrl: string;
  fetch?: typeof fetch;
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Calls apps/api with the session cookie and turns error responses into ApiError. */
export async function httpRequest<T>(options: HttpOptions, method: HttpMethod, path: string, body?: unknown): Promise<T> {
  const doFetch = options.fetch ?? globalThis.fetch;
  let response: Response;
  try {
    response = await doFetch(new URL(path, options.baseUrl), {
      method,
      credentials: "include",
      headers: body === undefined ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("network_error", "Could not reach Big Brain. Check your connection.", 0);
  }
  const data: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    if (isApiErrorBody(data)) throw ApiError.fromBody(data, response.status);
    throw new ApiError("server_error", "The server could not answer. Try again in a moment.", response.status);
  }
  return data as T;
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
}

export function bindHttp(options: HttpOptions): Http {
  return {
    baseUrl: options.baseUrl,
    get: (path) => httpRequest(options, "GET", path),
    post: (path, body) => httpRequest(options, "POST", path, body),
    put: (path, body) => httpRequest(options, "PUT", path, body),
    patch: (path, body) => httpRequest(options, "PATCH", path, body),
    delete: (path) => httpRequest(options, "DELETE", path),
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
