import { formatDate } from "@big-brain/shared";

/** Plain-text file with the recovery codes, made in the browser. Nothing is sent anywhere. */
export function recoveryCodesText(codes: string[], email: string | undefined, now: Date = new Date()): string {
  const lines = [
    "Big-Matrix Ops recovery codes",
    email ? `Account: ${email}` : null,
    `Created: ${formatDate(now)}`,
    "",
    "Each code works once. Use one if you cannot get a code from your authenticator app.",
    "Keep this file somewhere safe, such as a password manager.",
    "",
    ...codes.map((code, i) => `${String(i + 1).padStart(2, " ")}. ${code}`),
    "",
  ];
  return lines.filter((line): line is string => line !== null).join("\n");
}

export const RECOVERY_FILE_NAME = "big-brain-recovery-codes.txt";

/** Saves text as a file through a temporary link. */
export function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "JBSWY3DPEHPK3PXP" -> "JBSW Y3DP EHPK 3PXP", easier to type into an app. */
export function groupSecret(secret: string): string {
  return secret.replace(/(.{4})(?=.)/g, "$1 ");
}
