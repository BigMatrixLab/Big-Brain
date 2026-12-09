/** Checks for the signature image before it is sent. The API checks again. */
export const SIGNATURE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const SIGNATURE_MAX_BYTES = 1024 * 1024;
export const SIGNATURE_FILE_PROBLEM = "Choose a PNG, JPG or WebP file under 1 MB.";

/** The fix-it message when the file cannot be used, or undefined when it can. */
export function signatureFileProblem(file: Pick<File, "type" | "size">): string | undefined {
  if (!(SIGNATURE_TYPES as readonly string[]).includes(file.type)) return SIGNATURE_FILE_PROBLEM;
  if (file.size > SIGNATURE_MAX_BYTES || file.size === 0) return SIGNATURE_FILE_PROBLEM;
  return undefined;
}
