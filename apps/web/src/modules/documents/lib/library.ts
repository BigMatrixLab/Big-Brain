import type { LucideIcon } from "lucide-react";
import { AlarmClock, CircleAlert, CircleCheck, Clock, Minus } from "lucide-react";
import type { EntityId, LibraryDocumentSummary, LibraryHistoryEntry, LibraryHistoryAction } from "@big-brain/types";
import type { StatusTone } from "@big-brain/ui";

/** Largest file the library takes (decision 0012: library files are up to 25 MB). */
export const MAX_LIBRARY_FILE_BYTES = 25 * 1024 * 1024;

/** File types the add and new-version pickers offer. PDFs and images open in the viewer; the rest download. */
export const LIBRARY_ACCEPT = [".pdf", ".jpg", ".jpeg", ".png", ".doc", ".docx", ".xls", ".xlsx"];

/** "Company", "Lab", or "Company and Lab" when the document is for both. */
export function entityScopeLabel(scope: EntityId | null): string {
  if (scope === "solutions") return "Company";
  if (scope === "lab") return "Lab";
  return "Company and Lab";
}

export interface ExpiryInfo {
  label: string;
  tone: StatusTone;
  icon: LucideIcon;
}

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** Icon, word and tone for a document's expiry. The word always says it; colour is never the only signal. */
export function expiryInfo(doc: Pick<LibraryDocumentSummary, "expiryStatus" | "daysToExpiry">): ExpiryInfo {
  const days = doc.daysToExpiry;
  switch (doc.expiryStatus) {
    case "none":
      return { label: "No expiry", tone: "neutral", icon: Minus };
    case "expired":
      return { label: "Expired", tone: "red", icon: CircleAlert };
    case "soon":
      if (days === 0) return { label: "Expires today", tone: "amber", icon: AlarmClock };
      return { label: `Expires in ${plural(days ?? 0, "day")}`, tone: "amber", icon: Clock };
    default:
      return { label: days === null ? "Valid" : `Expires in ${plural(days, "day")}`, tone: "done", icon: CircleCheck };
  }
}

/** The file name without its extension: "NDA with Acme.pdf" becomes "NDA with Acme". */
export function titleFromFileName(name: string): string {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  return base.replace(/[_]+/g, " ").trim();
}

/** Comma, semicolon or new line separated text as a tag list, without blanks or repeats (case-insensitive). */
export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of text.split(/[,;\n]/)) {
    const tag = raw.trim();
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return tags;
}

const FIELD_LABEL: Record<string, string> = {
  title: "title",
  categoryId: "category",
  entityScope: "entity",
  counterparty: "counterparty",
  projectId: "project",
  opportunityId: "funding call",
  signedOn: "signed date",
  expiresOn: "expiry date",
  tags: "tags",
  notes: "notes",
  confidential: "confidential setting",
};

/** What a history row says, in plain words: "Edited the title and expiry date". */
export function historyText(entry: Pick<LibraryHistoryEntry, "action" | "oldValue" | "newValue">): string {
  const action: LibraryHistoryAction = entry.action;
  switch (action) {
    case "created":
      return "Added the document";
    case "version_added": {
      const version = entry.newValue?.version;
      return typeof version === "number" ? `Uploaded version ${version}` : "Uploaded a new version";
    }
    case "archived":
      return "Archived the document";
    case "restored":
      return "Restored the document";
    default: {
      const fields = Object.keys(entry.newValue ?? entry.oldValue ?? {}).map((key) => FIELD_LABEL[key] ?? key);
      if (fields.length === 0) return "Edited the details";
      const last = fields[fields.length - 1];
      const list = fields.length === 1 ? last : `${fields.slice(0, -1).join(", ")} and ${last}`;
      return `Edited the ${list}`;
    }
  }
}
