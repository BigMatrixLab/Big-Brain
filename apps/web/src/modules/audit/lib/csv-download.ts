/** "audit-log-2026-11-18.csv", dated in Dhaka. */
export function auditFileName(dayKey: string): string {
  return `audit-log-${dayKey}.csv`;
}

/** Saves CSV text as a file in the browser. Nothing leaves the device. */
export function downloadCsv(csv: string, fileName: string): void {
  // A byte order mark so spreadsheet apps read Bengali names and the taka sign correctly.
  const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
