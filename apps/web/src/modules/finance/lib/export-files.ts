import type { Workbook } from "./export-workbook";

/** Saves a Blob as a download with the given file name. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Builds the .xlsx in the browser and downloads it. write-excel-file (about 20 KB gzipped with its
 * zip dependency) is imported here, on click, so it never lands in the app's first-load bundle.
 */
export async function downloadWorkbook(book: Workbook): Promise<void> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const blob = await writeXlsxFile(book.sheets, { fontFamily: "Calibri", fontSize: 11 }).toBlob();
  saveBlob(blob, book.fileName);
}
