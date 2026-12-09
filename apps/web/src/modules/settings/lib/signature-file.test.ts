import { describe, expect, it } from "vitest";
import { SIGNATURE_FILE_PROBLEM, SIGNATURE_MAX_BYTES, signatureFileProblem } from "./signature-file";

describe("signature file check", () => {
  it("accepts PNG, JPG and WebP up to 1 MB", () => {
    expect(signatureFileProblem({ type: "image/png", size: 1000 })).toBeUndefined();
    expect(signatureFileProblem({ type: "image/jpeg", size: 1000 })).toBeUndefined();
    expect(signatureFileProblem({ type: "image/webp", size: SIGNATURE_MAX_BYTES })).toBeUndefined();
  });

  it("rejects other types, empty files and files over 1 MB with the fix", () => {
    expect(signatureFileProblem({ type: "image/gif", size: 1000 })).toBe(SIGNATURE_FILE_PROBLEM);
    expect(signatureFileProblem({ type: "application/pdf", size: 1000 })).toBe(SIGNATURE_FILE_PROBLEM);
    expect(signatureFileProblem({ type: "image/png", size: SIGNATURE_MAX_BYTES + 1 })).toBe(SIGNATURE_FILE_PROBLEM);
    expect(signatureFileProblem({ type: "image/png", size: 0 })).toBe(SIGNATURE_FILE_PROBLEM);
  });
});
