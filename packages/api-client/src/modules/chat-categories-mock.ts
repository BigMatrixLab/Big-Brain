import type { ChannelSummary, ChatCategory, ChatCategoryKind, ChatCategoryPlacement, Person } from "@big-brain/types";
import { AUTO_CATEGORY_NAME, AUTO_CATEGORY_POSITION, CHAT_CATEGORY, autoCategoryKind, projectCategoryId, projectOfCategory } from "@big-brain/shared";
import { projectSeeds } from "../mock/fixtures";
import { hasLevel, invalid, newId, notFound, requireLevel } from "../mock/transport";

/*
 * Chat sidebar categories in mock mode, shared by the chat and voice mocks. Same rules as
 * apps/api/src/modules/chat/categories.ts.
 */

interface CategoryRow {
  id: string;
  kind: ChatCategoryKind;
  name: string | null;
  projectId: string | null;
  position: number;
  deleted?: boolean;
}

interface Placement {
  /** Null: the channel's automatic category. */
  categoryId: string | null;
  position: number;
}

const ONLY_ADMINS = "Only Admins and Superadmins arrange chat categories.";
const FIXED = ["information", "channels", "company", "lab", "voice"] as const;

let rows: CategoryRow[] = [];
const text = new Map<string, Placement>();
const voice = new Map<string, Placement>();

export function resetMockChatCategories(): void {
  rows = [];
  text.clear();
  voice.clear();
}

/** A text channel's category: the one an Admin chose, or `own` (its automatic one). */
export function mockTextCategory(channelId: string, own: string | null): { categoryId: string | null; position: number } {
  const p = text.get(channelId);
  return { categoryId: own === null ? null : (p?.categoryId ?? own), position: p?.position ?? 0 };
}

/** A voice channel's category and position. */
export function mockVoiceCategory(channelId: string, own: string, position: number): { categoryId: string; position: number } {
  const p = voice.get(channelId);
  return { categoryId: p?.categoryId ?? own, position: p?.position ?? position };
}

/** The viewer's categories, in order. */
export function mockCategoriesFor(who: Person, summaries: readonly ChannelSummary[]): ChatCategory[] {
  const live = rows.filter((r) => !r.deleted);
  const stored = new Map(live.map((r) => [r.id, r]));
  const wanted = new Set<string>(projectSeeds.filter((p) => (p.memberIds as readonly string[]).includes(who.id)).map((p) => p.id));
  for (const s of summaries) {
    if (s.projectId) wanted.add(s.projectId);
    const p = s.categoryId ? projectOfCategory(s.categoryId) : null;
    if (p) wanted.add(p);
  }
  const projects = projectSeeds.filter((p) => hasLevel("admin", who) || wanted.has(p.id));
  const fixedId = (kind: (typeof FIXED)[number]) => CHAT_CATEGORY[kind];
  const out: ChatCategory[] = [
    ...FIXED.map((kind) => ({ id: fixedId(kind), kind, name: AUTO_CATEGORY_NAME[kind], projectId: null, position: stored.get(fixedId(kind))?.position ?? AUTO_CATEGORY_POSITION[kind] })),
    ...projects.map((p) => ({ id: projectCategoryId(p.id), kind: "project" as const, name: p.name, projectId: p.id, position: stored.get(projectCategoryId(p.id))?.position ?? AUTO_CATEGORY_POSITION.project })),
    ...live.filter((r) => r.kind === "custom").map((r) => ({ id: r.id, kind: "custom" as const, name: r.name ?? "Category", projectId: null, position: r.position })),
  ];
  return out.sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

function requireCategory(id: string): { kind: ChatCategoryKind; projectId: string | null; row?: CategoryRow } {
  const kind = autoCategoryKind(id);
  if (kind === "project") {
    const projectId = projectOfCategory(id) as string;
    if (!projectSeeds.some((p) => p.id === projectId)) notFound("That category");
    return { kind, projectId };
  }
  if (kind) return { kind, projectId: null };
  const row = rows.find((r) => r.id === id && !r.deleted && r.kind === "custom") ?? notFound("That category");
  return { kind: "custom", projectId: null, row };
}

export interface CategoryHooks {
  /** The text channel's automatic category, or undefined when there is no such channel (or it is a DM). */
  ownText(id: string): string | null | undefined;
}

// The voice mock registers how to find a voice channel's automatic category (it imports chat, so chat cannot import it).
let ownVoice: (id: string) => string | undefined = () => undefined;
export function registerVoiceCategoryLookup(lookup: (id: string) => string | undefined): void {
  ownVoice = lookup;
}

export function mockCategoryMethods(hooks: CategoryHooks) {
  return {
    createCategory: async (name: string): Promise<ChatCategory> => {
      requireLevel("admin", ONLY_ADMINS);
      const clean = name.trim();
      if (!clean) invalid("Name the category.");
      if (rows.some((r) => !r.deleted && r.kind === "custom" && (r.name ?? "").toLowerCase() === clean.toLowerCase())) invalid(`There is already a category called "${clean}".`);
      const row: CategoryRow = { id: newId("cat"), kind: "custom", name: clean, projectId: null, position: Math.max(AUTO_CATEGORY_POSITION.lab, ...rows.filter((r) => !r.deleted && r.kind !== "voice" && r.position < AUTO_CATEGORY_POSITION.voice).map((r) => r.position)) + 10 };
      rows.push(row);
      return { id: row.id, kind: "custom", name: clean, projectId: null, position: row.position };
    },
    renameCategory: async (id: string, name: string): Promise<ChatCategory> => {
      requireLevel("admin", ONLY_ADMINS);
      const found = requireCategory(id);
      if (!found.row) invalid("This category is named after what it holds, so it cannot be renamed.");
      if (!name.trim()) invalid("Name the category.");
      found.row.name = name.trim();
      return { id, kind: "custom", name: found.row.name, projectId: null, position: found.row.position };
    },
    deleteCategory: async (id: string): Promise<void> => {
      requireLevel("admin", ONLY_ADMINS);
      const found = requireCategory(id);
      if (!found.row) invalid("This category always exists. Move its channels instead.");
      found.row.deleted = true;
      for (const map of [text, voice]) for (const [k, p] of map) if (p.categoryId === id) map.set(k, { ...p, categoryId: null });
    },
    orderCategories: async (ids: string[]): Promise<void> => {
      requireLevel("admin", ONLY_ADMINS);
      [...new Set(ids)].forEach((id, i) => {
        const found = requireCategory(id);
        const row = found.row ?? rows.find((r) => r.id === id);
        if (row) {
          row.position = i * 10;
          row.deleted = false;
        } else rows.push({ id, kind: found.kind, name: null, projectId: found.projectId, position: i * 10 });
      });
    },
    placeInCategory: async (id: string, placement: ChatCategoryPlacement): Promise<void> => {
      requireLevel("admin", ONLY_ADMINS);
      requireCategory(id);
      const textIds = [...new Set(placement.text)];
      const voiceIds = [...new Set(placement.voice)];
      if (textIds.some((t) => !hooks.ownText(t))) notFound("One of those channels");
      if (voiceIds.some((v) => ownVoice(v) === undefined)) notFound("One of those voice channels");
      textIds.forEach((t, i) => text.set(t, { categoryId: hooks.ownText(t) === id ? null : id, position: i * 10 }));
      voiceIds.forEach((v, i) => voice.set(v, { categoryId: ownVoice(v) === id ? null : id, position: i }));
    },
  };
}
