import type { ApiErrorCode } from "@big-brain/types";
import type { Context } from "hono";
import { ZodError } from "zod";

/** An error in the shared format (docs/07-api/README.md, "Errors"). */
export class HttpError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly status: number,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export function invalid(message: string, details: Record<string, unknown> = {}): never {
  throw new HttpError("invalid_input", message, 400, details);
}

export function unauthenticated(message = "Sign in to continue."): never {
  throw new HttpError("unauthenticated", message, 401);
}

export function forbidden(message = "You do not have access to this."): never {
  throw new HttpError("forbidden", message, 403);
}

export function twoFactorRequired(): never {
  throw new HttpError("two_factor_required", "Set up two-factor authentication to continue.", 403);
}

export function passwordChangeRequired(): never {
  throw new HttpError("password_change_required", "Set a new password to continue.", 403);
}

/** Also used when something exists but the viewer may not know it does. */
export function notFound(what = "That item"): never {
  throw new HttpError("not_found", `${what} was not found. It may have been removed.`, 404);
}

export function conflict(message: string, details: Record<string, unknown> = {}): never {
  throw new HttpError("conflict", message, 409, details);
}

export function rateLimited(message = "Too many attempts. Try again in a few minutes.", details: Record<string, unknown> = {}): never {
  throw new HttpError("rate_limited", message, 429, details);
}

/** Maps a ZodError to invalid_input with one message per field ("lines.0" style paths). */
export function fromZod(error: ZodError): HttpError {
  const details: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.join(".") : "_";
    if (!details[key]) details[key] = issue.message;
  }
  const first = Object.values(details)[0] ?? "Check the highlighted fields.";
  return new HttpError("invalid_input", first, 400, details);
}

/** app.onError: every error leaves in the shared format. Never a stack trace. */
export function handleError(err: Error, c: Context): Response {
  const e = err instanceof ZodError ? fromZod(err) : err;
  if (e instanceof HttpError) {
    return c.json({ error: { code: e.code, message: e.message, details: e.details } }, e.status as 400);
  }
  console.error("Unhandled error", err.name, err.message);
  return c.json({ error: { code: "server_error", message: "Something went wrong on our side. Try again in a moment.", details: {} } }, 500);
}
