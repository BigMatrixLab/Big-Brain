import { schema, type Db } from "@big-brain/db";
import type { DocumentSignerOption } from "@big-brain/types";
import { and, asc, eq } from "drizzle-orm";
import { avatarUrl } from "../../common/people";
import { invalid } from "../../common/errors";

// Superadmin signers for issued documents. The signer's name, role name and signature are copied onto
// the document when it is issued (documents.signatory_*), so later changes never alter an issued document.

/** Active Superadmins with their role name and signature: one query. */
export async function listSigners(db: Db, origin: string): Promise<DocumentSignerOption[]> {
  const rows = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      title: schema.roles.name,
      signatureFileId: schema.users.signatureFileId,
      avatarFileId: schema.users.avatarFileId,
    })
    .from(schema.users)
    .innerJoin(schema.roles, eq(schema.roles.id, schema.users.roleId))
    .where(and(eq(schema.users.permissionLevel, "superadmin"), eq(schema.users.status, "active")))
    .orderBy(asc(schema.users.name))
    .all();
  return rows.map((r) => {
    const avatar = avatarUrl(origin, r);
    return { userId: r.id, name: r.name, title: r.title, signatureFileId: r.signatureFileId, ...(avatar ? { avatarUrl: avatar } : {}) };
  });
}

export interface SignatorySnapshot {
  signatoryUserId: string;
  signatoryName: string;
  signatoryTitle: string;
  signatorySignatureFileId: string | null;
}

/** The chosen signer as it is right now. 422 invalid unless they are an active Superadmin. */
export async function snapshotSigner(db: Db, userId: string): Promise<SignatorySnapshot> {
  const row = await db
    .select({ id: schema.users.id, name: schema.users.name, title: schema.roles.name, signatureFileId: schema.users.signatureFileId })
    .from(schema.users)
    .innerJoin(schema.roles, eq(schema.roles.id, schema.users.roleId))
    .where(and(eq(schema.users.id, userId), eq(schema.users.permissionLevel, "superadmin"), eq(schema.users.status, "active")))
    .get();
  if (!row) invalid("Choose an active Superadmin as the signer.", { signatoryUserId: "Choose an active Superadmin as the signer." });
  return { signatoryUserId: row.id, signatoryName: row.name, signatoryTitle: row.title, signatorySignatureFileId: row.signatureFileId };
}
