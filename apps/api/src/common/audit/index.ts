import { schema, type Db } from "@big-brain/db";
import type { AuditAction, AuditTargetType } from "@big-brain/types";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { clientIp } from "../proxy";
import { newId } from "../../lib/ids";

export interface AuditInput {
  actorId: string;
  action: AuditAction;
  target: { type: AuditTargetType; id: string; label: string };
  /** One plain sentence. Never passwords, tokens, codes or salary amounts. */
  details: string;
  metadata?: Record<string, unknown>;
}

/**
 * The audit_log insert for a sensitive action. Put it in the same db.batch()
 * as the change it records (backend.md). For audited reads, run it on its own.
 */
export function auditInsert(db: Db, c: Context<AppEnv>, input: AuditInput) {
  const now = Date.now();
  return db.insert(schema.auditLog).values({
    id: newId("aud", now),
    actorId: input.actorId,
    action: input.action,
    targetType: input.target.type,
    targetId: input.target.id,
    targetLabel: input.target.label,
    details: input.details,
    metadata: input.metadata ?? null,
    ipAddress: clientIp(c),
    userAgent: c.req.header("user-agent") ?? null,
    createdAt: now,
  });
}
