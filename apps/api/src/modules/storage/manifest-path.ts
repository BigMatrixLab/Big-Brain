import { dhakaDayKey } from "@big-brain/shared";

// Builds the export path of a stored file (docs/07-api, "Admin: storage"). Pure string work, no queries.

const MAX_SEGMENT = 120;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
// "/" "\" ":" "*" "?" quote "<" ">" "|" and control characters are not allowed on at least one of Windows, macOS and Linux.
// eslint-disable-next-line no-control-regex
const ILLEGAL = /[/\\:*?"<>|\u0000-\u001f\u007f]/g;

/** Readable folder per `files.owner_module`. Unknown modules keep their raw name. */
const MODULE_FOLDERS: Record<string, string> = {
  card: "Projects",
  chat: "Chat",
  expense: "Expenses",
  fund: "Funds",
  fund_call: "Fund tracker",
  document: "Documents",
  person_file: "People",
  leave: "Leave",
  avatar: "Avatars",
  library: "Library",
};

export function moduleFolder(ownerModule: string): string {
  return MODULE_FOLDERS[ownerModule] ?? ownerModule;
}

/** Lower-case extension without the dot, or "" when the name has none (".gitignore" has none). */
export function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  if (dot <= 0 || dot === filename.length - 1) return "";
  return filename.slice(dot + 1).toLowerCase().replace(ILLEGAL, "").replace(/[\s.]/g, "").slice(0, 10);
}

/** Splits ".pdf" off the end so a long name can be cut without losing it. */
function splitExtension(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf(".");
  if (dot > 0 && name.length - dot <= 11) return { stem: name.slice(0, dot), ext: name.slice(dot) };
  return { stem: name, ext: "" };
}

/** One safe folder or file name: no illegal characters, no trailing dot or space, not a Windows device name, at most 120 characters. */
export function safeSegment(name: string): string {
  const cleaned = name.replace(ILLEGAL, "-").replace(/[. ]+$/, "").trim();
  const { stem, ext } = splitExtension(cleaned);
  let base = stem.slice(0, Math.max(1, MAX_SEGMENT - ext.length)).replace(/[. ]+$/, "").trim();
  if (!base) return "untitled";
  // "CON", "con.txt" and "CON.tar.gz" are all device names on Windows.
  if (RESERVED.test(base.split(".")[0] ?? "")) base += "_";
  return `${base}${ext}`.slice(0, MAX_SEGMENT + 1);
}

/** Cuts `title` so that `title + tail + ext` fits in one segment, then cleans it. */
function libraryFileName(title: string, tail: string, ext: string): string {
  const dotExt = ext ? `.${ext}` : "";
  const room = Math.max(1, MAX_SEGMENT - tail.length - dotExt.length);
  const stem = safeSegment(title).slice(0, room).replace(/[. ]+$/, "") || "untitled";
  return safeSegment(`${stem}${tail}${dotExt}`);
}

export interface LibraryPathInput {
  entity: string;
  category: string;
  title: string;
  version: number;
  filename: string;
  /** Last 6 characters of the document id, set only when another document in the same entity and category has the same title. */
  disambiguate?: string;
}

/** `Library/<Company|Lab|Both>/<category>/<title> (v<n>).<ext>`, with ` [<id>]` after the version when titles clash. */
export function libraryPath(input: LibraryPathInput): string {
  const tail = ` (v${input.version})${input.disambiguate ? ` [${input.disambiguate}]` : ""}`;
  const file = libraryFileName(input.title, tail, extensionOf(input.filename));
  return ["Library", safeSegment(input.entity), safeSegment(input.category), file].join("/");
}

export interface OtherPathInput {
  ownerModule: string;
  id: string;
  filename: string;
  createdAt: number;
}

/** `<Module>/<yyyy-mm>/<id>-<filename>`, the month taken in Dhaka time. */
export function otherPath(input: OtherPathInput): string {
  const month = dhakaDayKey(input.createdAt).slice(0, 7);
  return [safeSegment(moduleFolder(input.ownerModule)), month, safeSegment(`${input.id}-${input.filename}`)].join("/");
}

export function entityLabel(scope: "solutions" | "lab" | null): "Company" | "Lab" | "Both" {
  return scope === "solutions" ? "Company" : scope === "lab" ? "Lab" : "Both";
}
