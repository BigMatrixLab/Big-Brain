import type { UploadKind } from "@big-brain/types";

export const UPLOAD_KINDS: { value: UploadKind; label: string }[] = [
  { value: "cv", label: "CV" },
  { value: "nid", label: "National ID scan" },
  { value: "certificate", label: "Certificate" },
  { value: "contract", label: "Signed contract or NDA" },
  { value: "other", label: "Something else" },
];

/** Title for an upload: the kind ("CV"), or the file name without its extension for "Something else". */
export function uploadTitle(kind: UploadKind, fileName: string): string {
  if (kind === "other") return fileName.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim() || "File";
  if (kind === "contract") return "Signed contract";
  if (kind === "nid") return "National ID";
  return UPLOAD_KINDS.find((k) => k.value === kind)?.label ?? "File";
}
