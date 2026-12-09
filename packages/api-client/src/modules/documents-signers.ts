import type { DocumentSignatory, DocumentSignerOption } from "@big-brain/types";
import { invalid } from "../mock/transport";
import { activeSuperadmins } from "./people-mock-helpers";
import { signatureFiles } from "./people-signature-store";

/** Mock of GET /v1/documents/signers: the active Superadmins, titled by role name, with their uploaded signature. */
export function mockSigners(): DocumentSignerOption[] {
  return activeSuperadmins().map((p) => ({
    userId: p.id,
    name: p.name,
    title: p.role.name,
    signatureFileId: signatureFiles.get(p.id) ?? null,
    ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}),
  }));
}

/** The signatory snapshot for a chosen Superadmin; "invalid" when the person is not one. */
export function mockSignatory(userId: string): DocumentSignatory {
  const signer = mockSigners().find((s) => s.userId === userId);
  if (!signer) invalid("Choose a Superadmin as the signer.", { field: "signatoryUserId" });
  return { userId: signer.userId, name: signer.name, title: signer.title, signatureFileId: signer.signatureFileId };
}
