/** Mock state for Superadmin signatures: person id to the file id of their signature. Reset with the people mock. */
export const signatureFiles = new Map<string, string>();

export function resetSignatureMock(): void {
  signatureFiles.clear();
}
