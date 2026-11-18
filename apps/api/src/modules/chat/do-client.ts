import type { ApiErrorCode } from "@big-brain/types";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { HttpError } from "../../common/errors";
import { apiOrigin } from "../../common/people";
import type { DoOp, DoRequest } from "./do-types";

export function isDemo(env: AppEnv["Bindings"]): boolean {
  return env.SEED_DEMO === "1";
}

/**
 * Calls a conversation's Durable Object with the viewer the Worker verified.
 * The object's errors come back in the shared error format and are rethrown here.
 */
export async function callConversation<T>(c: Context<AppEnv>, conversationId: string, viewerId: string, op: DoOp): Promise<T> {
  const stub = c.env.CONVERSATIONS.get(c.env.CONVERSATIONS.idFromName(conversationId));
  const body: DoRequest = { ...op, conversationId, viewerId, origin: apiOrigin(c), demo: isDemo(c.env) };
  const res = await stub.fetch("https://conversation/rpc", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) {
    const parsed = (await res.json().catch(() => null)) as { error?: { code: ApiErrorCode; message: string; details?: Record<string, unknown> } } | null;
    if (parsed?.error) throw new HttpError(parsed.error.code, parsed.error.message, res.status, parsed.error.details ?? {});
    throw new HttpError("server_error", "Something went wrong on our side. Try again in a moment.", 500);
  }
  return (await res.json()) as T;
}
