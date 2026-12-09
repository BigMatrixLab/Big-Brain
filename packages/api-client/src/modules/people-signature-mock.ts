import type { MySignature } from "@big-brain/types";
import { rememberBlob } from "../mock/blobs";
import { invalid, mockRead, mockWrite } from "../mock/transport";
import { superadminOnly } from "./people-mock-helpers";
import { signatureFiles } from "./people-signature-store";

/*
 * Own signature for the mock API, like the server (apps/api, GET/PUT/DELETE /v1/me/signature): Superadmins only,
 * PNG, JPG or WebP under 1 MB. The picked file stays in memory so `api.files.url(fileId)` returns an object URL.
 */

export const SIGNATURE_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const SIGNATURE_MAX_BYTES = 1024 * 1024;
export const SIGNATURE_MESSAGE = "Choose a PNG, JPG or WebP signature under 1 MB.";
const FORBIDDEN = "Only Superadmins have a signature.";

export function checkSignatureFile(file: { type: string; size: number }): void {
  if (!SIGNATURE_TYPES.includes(file.type) || file.size > SIGNATURE_MAX_BYTES || file.size <= 0) invalid(SIGNATURE_MESSAGE, { field: "signature" });
}

export function mockSignatureMethods() {
  return {
    mySignature: (): Promise<MySignature> =>
      mockRead(() => ({ fileId: signatureFiles.get(superadminOnly(FORBIDDEN).id) ?? null })),
    setMySignature: (file: File | null): Promise<MySignature> =>
      mockWrite(() => {
        const who = superadminOnly(FORBIDDEN);
        if (file === null) {
          signatureFiles.delete(who.id);
          return { fileId: null };
        }
        checkSignatureFile(file);
        const fileId = rememberBlob(file);
        signatureFiles.set(who.id, fileId);
        return { fileId };
      }),
  };
}
