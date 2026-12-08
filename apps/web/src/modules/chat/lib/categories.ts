import { CHAT_CATEGORY } from "@big-brain/shared";
import type { ChannelGroups, ChannelSummary, ChatCategory, VoiceChannel } from "@big-brain/types";

/** One category in Chat's sidebar: its text channels, then its voice channels, each in their order. */
export interface CategoryBlock {
  category: ChatCategory;
  text: ChannelSummary[];
  voice: VoiceChannel[];
}

const FALLBACK: ChatCategory = { id: CHAT_CATEGORY.channels, kind: "channels", name: "Channels", projectId: null, position: 200 };

const textOrder = (a: ChannelSummary, b: ChannelSummary) => Number(a.archived) - Number(b.archived) || a.position - b.position || a.name.localeCompare(b.name);
const voiceOrder = (a: VoiceChannel, b: VoiceChannel) => a.position - b.position || a.name.localeCompare(b.name);

/**
 * Files the text and voice channels into the categories, in the categories' order. A channel whose category the
 * viewer does not have (or an older server without categories) goes under Channels.
 */
export function arrangeCategories(groups: Pick<ChannelGroups, "projects" | "company" | "private" | "categories">, voice: readonly VoiceChannel[]): CategoryBlock[] {
  const categories = groups.categories?.length ? groups.categories : [FALLBACK];
  const blocks = new Map<string, CategoryBlock>(categories.map((c) => [c.id, { category: c, text: [], voice: [] }]));
  const fallback = blocks.get(CHAT_CATEGORY.channels) ?? (blocks.values().next().value as CategoryBlock);
  const home = (id: string | null | undefined) => (id ? blocks.get(id) : undefined) ?? fallback;
  for (const c of [...groups.projects, ...groups.company, ...groups.private]) home(c.categoryId).text.push(c);
  for (const v of voice) home(v.categoryId).voice.push(v);
  for (const b of blocks.values()) {
    b.text.sort(textOrder);
    b.voice.sort(voiceOrder);
  }
  return [...blocks.values()];
}

/** Text channels in the order the sidebar shows them, then the DMs: for Alt+Up and Alt+Down. */
export function sidebarOrder(groups: ChannelGroups): ChannelSummary[] {
  return [...arrangeCategories(groups, []).flatMap((b) => b.text), ...groups.direct];
}

/** A channel row that can be dragged, or the place it is dropped before. */
export type ChatDragItem = { type: "text" | "voice"; id: string } | { type: "category"; id: string };

const DRAG_TYPE = "application/x-bb-chat";

export function writeDrag(dataTransfer: DataTransfer, item: ChatDragItem): void {
  dataTransfer.setData(DRAG_TYPE, JSON.stringify(item));
  dataTransfer.setData("text/plain", item.id);
  dataTransfer.effectAllowed = "move";
}

export function readDrag(dataTransfer: DataTransfer): ChatDragItem | null {
  try {
    const raw = dataTransfer.getData(DRAG_TYPE);
    return raw ? (JSON.parse(raw) as ChatDragItem) : null;
  } catch {
    return null;
  }
}

export function isChatDrag(dataTransfer: DataTransfer): boolean {
  return dataTransfer.types.includes(DRAG_TYPE);
}

/** `list` with `id` moved to just before `beforeId` (or to the end). */
export function moveBefore(list: readonly string[], id: string, beforeId: string | null): string[] {
  const rest = list.filter((x) => x !== id);
  const at = beforeId ? rest.indexOf(beforeId) : -1;
  if (at < 0) return [...rest, id];
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/** `list` with `id` one place up (-1) or down (+1). */
export function nudge(list: readonly string[], id: string, delta: -1 | 1): string[] {
  const i = list.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return [...list];
  const out = [...list];
  [out[i], out[j]] = [out[j] as string, out[i] as string];
  return out;
}
