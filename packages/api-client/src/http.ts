import { ApiError, isApiErrorBody } from "./errors";

export interface HttpOptions {
  baseUrl: string;
  fetch?: typeof fetch;
}

/** Calls apps/api with the session cookie and turns error responses into ApiError. */
export async function httpGet<T>(options: HttpOptions, path: string): Promise<T> {
  const doFetch = options.fetch ?? globalThis.fetch;
  let response: Response;
  try {
    response = await doFetch(new URL(path, options.baseUrl), {
      credentials: "include",
      headers: { accept: "application/json" },
    });
  } catch {
    throw new ApiError("network_error", "Could not reach Big Brain. Check your connection.", 0);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (isApiErrorBody(body)) throw ApiError.fromBody(body, response.status);
    throw new ApiError("server_error", "The server could not answer. Try again in a moment.", response.status);
  }
  return body as T;
}
