import type { ApiErrorBody, ApiErrorCode } from "@big-brain/types";

/** Thrown by every client call that fails. Mirrors the shared error format. */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details: Record<string, unknown>;

  constructor(code: ApiErrorCode, message: string, status: number, details: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }

  static fromBody(body: ApiErrorBody, status: number): ApiError {
    return new ApiError(body.error.code, body.error.message, status, body.error.details ?? {});
  }
}

export function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== "object" || value === null || !("error" in value)) return false;
  const error = (value as { error: unknown }).error;
  return typeof error === "object" && error !== null && "code" in error && "message" in error;
}
