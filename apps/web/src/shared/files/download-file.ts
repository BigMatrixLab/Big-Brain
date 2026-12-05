import { withDownloadFlag } from "./file-kind";

/**
 * Starts a browser download for a stored file. Fetches a fresh signed link first (links expire),
 * asks the server for an attachment with `dl=1`, then clicks a hidden anchor.
 * Mock-build `blob:` links are used as they are.
 */
export async function downloadFile(name: string, getUrl: () => Promise<string>): Promise<void> {
  const url = withDownloadFlag(await getUrl());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener noreferrer";
  link.hidden = true;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
