import type { LucideIcon } from "lucide-react";
import { Building2, FileImage, FileText, FolderOpen, Layers } from "lucide-react";
import type { DocumentCategory, HubEntity, HubItem, HubItemKind, HubItemsQuery, HubView } from "@big-brain/types";
import { daysBetween } from "@big-brain/api-client/modules/documents-hub";
import { ENTITY_LABEL } from "./documents";

/** What each kind of Hub item is called in filters and on rows. */
export const KIND_LABEL: Record<HubItemKind, string> = {
  issued: "Issued letter",
  upload: "Person's file",
  library: "Organisation file",
};

export const KIND_OPTIONS = [
  { value: "issued", label: "Issued letters" },
  { value: "upload", label: "People's files" },
  { value: "library", label: "Organisation files" },
];

export const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "title", label: "Title, A to Z" },
  { value: "expiry", label: "Expires soonest" },
];

export const VIEW_LABEL: Record<HubView, string> = {
  all: "All documents",
  drafts: "Drafts",
  expiring: "Expiring in 30 days",
  confidential: "Confidential",
  archived: "Archived",
};

/** "upload:upl_01" in the address opens that item's sheet. */
export function itemKey(item: { kind: HubItemKind; id: string }): string {
  return `${item.kind}:${item.id}`;
}

export function parseItemKey(value: string | null): { kind: HubItemKind; id: string } | null {
  if (!value) return null;
  const [kind, ...rest] = value.split(":");
  const id = rest.join(":");
  if (!id || (kind !== "issued" && kind !== "upload" && kind !== "library")) return null;
  return { kind, id };
}

/** Category choices with sub-categories under their parent: "Funding", "Funding › Grants". */
export function categoryOptions(categories: readonly DocumentCategory[], keep?: string): { value: string; label: string }[] {
  const top = categories.filter((c) => !c.parentId).sort((a, b) => a.position - b.position);
  const out: { value: string; label: string }[] = [];
  for (const parent of top) {
    if (!parent.retired || parent.id === keep) out.push({ value: parent.id, label: parent.name });
    for (const child of categories.filter((c) => c.parentId === parent.id).sort((a, b) => a.position - b.position)) {
      if (!child.retired || child.id === keep) out.push({ value: child.id, label: `${parent.name} › ${child.name}` });
    }
  }
  return out;
}

export function entityLabel(entity: HubEntity | null): { name: string; icon: LucideIcon } | null {
  if (!entity) return null;
  if (entity === "both") return { name: "Company and Lab", icon: Layers };
  return ENTITY_LABEL[entity];
}

export function fileIcon(item: HubItem): LucideIcon {
  if (item.kind === "issued") return FileText;
  if (item.file?.mimeType.startsWith("image/")) return FileImage;
  return item.kind === "library" ? FolderOpen : FileText;
}

/** "Expires in 12 days", "Expired 3 days ago", with a tone once it is close. */
export function expiryState(expiresOn: string | null, today: string): { text: string; tone: "danger" | "attention" | null } | null {
  if (!expiresOn) return null;
  const left = daysBetween(today, expiresOn);
  if (left < 0) return { text: `Expired ${-left === 1 ? "yesterday" : `${-left} days ago`}`, tone: "danger" };
  if (left === 0) return { text: "Expires today", tone: "danger" };
  if (left <= 7) return { text: `Expires in ${left} ${left === 1 ? "day" : "days"}`, tone: "danger" };
  if (left <= 30) return { text: `Expires in ${left} days`, tone: "attention" };
  return { text: "", tone: null };
}

/** Comma-separated tags as typed, cleaned the way the server stores them. */
export function parseTags(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(",")) {
    const tag = raw.trim().replace(/\s+/g, " ").toLowerCase();
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out;
}

/** The Hub's address: view, filters, the open item, and the issue and upload sheets. */
export interface HubParams extends Pick<HubItemsQuery, "view" | "categoryId" | "personId" | "tag" | "kind" | "status" | "q" | "sort"> {}

export function hubParamsFrom(params: URLSearchParams): HubParams {
  const view = params.get("view");
  const kind = params.get("kind");
  const status = params.get("status");
  const sort = params.get("sort");
  return {
    view: view === "drafts" || view === "expiring" || view === "confidential" || view === "archived" ? view : "all",
    categoryId: params.get("cat") ?? undefined,
    personId: params.get("person") ?? undefined,
    tag: params.get("tag") ?? undefined,
    kind: kind === "issued" || kind === "upload" || kind === "library" ? kind : undefined,
    status: status === "draft" || status === "issued" || status === "revoked" ? status : undefined,
    q: params.get("q") ?? undefined,
    sort: sort === "oldest" || sort === "title" || sort === "expiry" ? sort : "newest",
  };
}

export const ENTITY_CHOICES: { value: HubEntity; label: string; icon: LucideIcon }[] = [
  { value: "solutions", label: "Company", icon: Building2 },
  { value: "lab", label: "Lab", icon: ENTITY_LABEL.lab.icon },
  { value: "both", label: "Both", icon: Layers },
];
