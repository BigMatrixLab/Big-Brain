import type { DocumentSignatory, DocumentSignerOption } from "@big-brain/types";
import { DOCUMENT_TEXT_PREFIX } from "@big-brain/types";
import type { DocumentFields } from "@big-brain/types";

/** The wording keys the issuer can edit on the page; changing the signer clears them. */
const SIGNER_TEXT_KEYS = [`${DOCUMENT_TEXT_PREFIX}sign.name`, `${DOCUMENT_TEXT_PREFIX}sign.meta`];

/**
 * Who is selected: the wanted id when it is in the list, else the viewer when they are a Superadmin in the
 * list, else the first entry. Null for an empty list (the entity default stays).
 */
export function chooseSigner(signers: readonly DocumentSignerOption[], wantedId: string | null | undefined, viewerId: string | null | undefined): DocumentSignerOption | null {
  return signers.find((s) => s.userId === wantedId) ?? signers.find((s) => s.userId === viewerId) ?? signers[0] ?? null;
}

/** What the page shows for a chosen signer. The signature link is resolved later, from the file id. */
export function signatoryFor(signer: DocumentSignerOption): DocumentSignatory {
  return { userId: signer.userId, name: signer.name, title: signer.title, signatureFileId: signer.signatureFileId };
}

/** "Dr. Mohammad Moniruddin, CEO": the name and designation as one dropdown line. */
export function signerLabel(signer: Pick<DocumentSignerOption, "name" | "title">): string {
  return [signer.name, signer.title].filter(Boolean).join(", ");
}

/** True when the signer has no signature uploaded, so the page prints a blank line. */
export function lacksSignature(signer: Pick<DocumentSignerOption, "signatureFileId"> | null): boolean {
  return !!signer && !signer.signatureFileId;
}

/** The fields without the issuer's edits of the signer name and title. Same object when there is nothing to clear. */
export function clearSignerEdits(fields: DocumentFields): DocumentFields {
  if (!SIGNER_TEXT_KEYS.some((k) => k in fields)) return fields;
  return Object.fromEntries(Object.entries(fields).filter(([k]) => !SIGNER_TEXT_KEYS.includes(k)));
}
