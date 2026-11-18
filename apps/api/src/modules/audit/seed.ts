import { schema } from "@big-brain/db";
import { seed as mockAuditEntries } from "@big-brain/api-client/modules/audit";
import { seedRows, type ModuleSeed } from "../../seed/types";

// Demo data for the audit module: the mock's entries, with the same ids, actors, targets and times.
// The mock keeps the device label ("Chrome on Windows") where a real request stores the user agent.

export const seed: ModuleSeed = async () => [
  seedRows(
    schema.auditLog,
    mockAuditEntries().map((e) => ({
      id: e.id,
      actorId: e.actor.id,
      action: e.action,
      targetType: e.target.type,
      targetId: e.target.id,
      targetLabel: e.target.label,
      details: e.details,
      metadata: null,
      ipAddress: e.ip,
      userAgent: e.device,
      createdAt: Date.parse(e.at),
    })),
  ),
];
