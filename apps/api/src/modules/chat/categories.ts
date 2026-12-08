import { schema, type Db } from "@big-brain/db";
import { AUTO_CATEGORY_NAME, AUTO_CATEGORY_POSITION, autoCategoryKind, projectCategoryId, projectOfCategory, textChannelCategory, voiceChannelCategory } from "@big-brain/shared";
import type { ChannelSummary, ChatCategory, ChatCategoryKind, ChatCategoryPlacement } from "@big-brain/types";
import { chatCategoryInput, chatCategoryOrderInput, chatCategoryPlacementInput } from "@big-brain/validation";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { auditInsert } from "../../common/audit";
import { invalid, notFound } from "../../common/errors";
import { isAdmin } from "../../common/permissions";
import { requireLevel, type Viewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";

/*
 * Chat's sidebar categories (Discord style). Text and voice channels share them. Every channel has an automatic
 * category from what it is (packages/shared chat-categories); Admins make their own categories, order them, and
 * move channels between them. Members see the result. Deleting a category sends its channels back to their own.
 */

type Batch = BatchItem<"sqlite">;
type CategoryRow = typeof schema.chatCategories.$inferSelect;
const ONLY_ADMINS = "Only Admins and Superadmins arrange chat categories.";
const FIXED = ["information", "channels", "company", "lab", "voice"] as const;
const FIXED_ID = { information: "cat_info", channels: "cat_channels", company: "cat_company", lab: "cat_lab", voice: "cat_voice" } as const;

/** A text channel's category: the one an Admin chose, or its automatic one. */
export function textCategoryOf(conv: typeof schema.conversations.$inferSelect): string | null {
  if (conv.kind === "dm") return null;
  return conv.categoryId ?? textChannelCategory({ kind: conv.kind, projectId: conv.projectId, entityId: conv.entityId as "solutions" | "lab" | null, postLevel: conv.postLevel });
}

/** A voice channel's category: the one an Admin chose, or its automatic one. */
export function voiceCategoryOf(row: { categoryId: string | null; projectId: string | null; entityScope: "solutions" | "lab" | null }): string {
  return row.categoryId ?? voiceChannelCategory(row);
}

async function liveRows(db: Db): Promise<CategoryRow[]> {
  return db.select().from(schema.chatCategories).where(isNull(schema.chatCategories.deletedAt)).all();
}

/**
 * The categories the viewer's sidebar can use, in order: the fixed automatic ones, one per project the viewer works
 * in (every project for Admins), and the custom ones. The sidebar hides the ones that hold nothing for the viewer.
 */
export async function categoriesFor(db: Db, viewer: Viewer, summaries: readonly ChannelSummary[]): Promise<ChatCategory[]> {
  const rows = await liveRows(db);
  const stored = new Map(rows.map((r) => [r.id, r]));
  const wanted = new Set<string>();
  for (const s of summaries) {
    if (s.projectId) wanted.add(s.projectId);
    const p = s.categoryId ? projectOfCategory(s.categoryId) : null;
    if (p) wanted.add(p);
  }
  const projects = isAdmin(viewer)
    ? await db.select({ id: schema.projects.id, name: schema.projects.name }).from(schema.projects).all()
    : await (async () => {
        const mine = await db
          .select({ id: schema.projectMembers.projectId })
          .from(schema.projectMembers)
          .where(and(eq(schema.projectMembers.userId, viewer.id), isNull(schema.projectMembers.removedAt)))
          .all();
        for (const m of mine) wanted.add(m.id);
        return wanted.size ? db.select({ id: schema.projects.id, name: schema.projects.name }).from(schema.projects).where(inArray(schema.projects.id, [...wanted])).all() : [];
      })();

  const out: ChatCategory[] = [
    ...FIXED.map((kind) => ({ id: FIXED_ID[kind], kind, name: AUTO_CATEGORY_NAME[kind], projectId: null, position: stored.get(FIXED_ID[kind])?.position ?? AUTO_CATEGORY_POSITION[kind] })),
    ...projects.map((p) => {
      const id = projectCategoryId(p.id);
      return { id, kind: "project" as const, name: p.name, projectId: p.id, position: stored.get(id)?.position ?? AUTO_CATEGORY_POSITION.project };
    }),
    ...rows.filter((r) => r.kind === "custom").map((r) => ({ id: r.id, kind: "custom" as const, name: r.name ?? "Category", projectId: null, position: r.position })),
  ];
  return out.sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

/** A category id an Admin may use: an automatic one (a project that exists), or a live custom one. */
async function requireCategory(db: Db, id: string): Promise<{ id: string; kind: ChatCategoryKind; projectId: string | null; row: CategoryRow | undefined }> {
  const kind = autoCategoryKind(id);
  const row = await db.select().from(schema.chatCategories).where(eq(schema.chatCategories.id, id)).get();
  if (kind === "project") {
    const projectId = projectOfCategory(id) as string;
    const project = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.id, projectId)).get();
    if (!project) notFound("That category");
    return { id, kind, projectId, row };
  }
  if (kind) return { id, kind, projectId: null, row };
  if (!row || row.deletedAt !== null || row.kind !== "custom") notFound("That category");
  return { id, kind: "custom", projectId: null, row };
}

function toCategory(row: CategoryRow): ChatCategory {
  return { id: row.id, kind: "custom", name: row.name ?? "Category", projectId: null, position: row.position };
}

export const categoryRoutes = new Hono<AppEnv>();

/** A new custom category, placed last. */
categoryRoutes.post("/v1/chat/categories", async (c) => {
  const viewer = requireLevel(c, "admin", ONLY_ADMINS);
  const { name } = await parseBody(c, chatCategoryInput);
  const db = c.var.db;
  const rows = await liveRows(db);
  if (rows.some((r) => r.kind === "custom" && (r.name ?? "").toLowerCase() === name.toLowerCase())) invalid(`There is already a category called "${name}".`);
  // After the last text category; Voice channels stays below until an Admin reorders.
  const position = Math.max(AUTO_CATEGORY_POSITION.lab, ...rows.filter((r) => r.kind !== "voice" && r.position < AUTO_CATEGORY_POSITION.voice).map((r) => r.position)) + 10;
  const now = Date.now();
  const row: CategoryRow = { id: newId("cat", now), kind: "custom", name, projectId: null, position, createdBy: viewer.id, createdAt: now, updatedAt: now, deletedAt: null };
  await db.batch([
    db.insert(schema.chatCategories).values(row),
    auditInsert(db, c, { actorId: viewer.id, action: "chat.category_created", target: { type: "conversation", id: row.id, label: name }, details: `Chat category "${name}" created` }),
  ]);
  return c.json(toCategory(row), 201);
});

/** Renames a custom category. Automatic ones take their names from what they are. */
categoryRoutes.patch("/v1/chat/categories/:id", async (c) => {
  const viewer = requireLevel(c, "admin", ONLY_ADMINS);
  const { name } = await parseBody(c, chatCategoryInput);
  const db = c.var.db;
  const found = await requireCategory(db, c.req.param("id"));
  if (found.kind !== "custom" || !found.row) invalid("This category is named after what it holds, so it cannot be renamed.");
  const now = Date.now();
  await db.batch([
    db.update(schema.chatCategories).set({ name, updatedAt: now }).where(eq(schema.chatCategories.id, found.id)),
    auditInsert(db, c, { actorId: viewer.id, action: "chat.category_renamed", target: { type: "conversation", id: found.id, label: name }, details: `Chat category "${found.row.name ?? ""}" renamed to "${name}"` }),
  ]);
  return c.json(toCategory({ ...found.row, name, updatedAt: now }));
});

/** Deletes a custom category. Its channels go back to their own categories; no channel is deleted. */
categoryRoutes.delete("/v1/chat/categories/:id", async (c) => {
  const viewer = requireLevel(c, "admin", ONLY_ADMINS);
  const db = c.var.db;
  const found = await requireCategory(db, c.req.param("id"));
  if (found.kind !== "custom" || !found.row) invalid("This category always exists. Move its channels instead.");
  const now = Date.now();
  await db.batch([
    db.update(schema.conversations).set({ categoryId: null }).where(eq(schema.conversations.categoryId, found.id)),
    db.update(schema.voiceRooms).set({ categoryId: null }).where(eq(schema.voiceRooms.categoryId, found.id)),
    db.update(schema.chatCategories).set({ deletedAt: now, updatedAt: now }).where(eq(schema.chatCategories.id, found.id)),
    auditInsert(db, c, { actorId: viewer.id, action: "chat.category_deleted", target: { type: "conversation", id: found.id, label: found.row.name ?? "Category" }, details: `Chat category "${found.row.name ?? ""}" deleted; its channels went back to their own categories` }),
  ]);
  return c.body(null, 204);
});

/** Puts the categories in this order. Automatic ones get a row here to keep their place. */
categoryRoutes.put("/v1/chat/categories/order", async (c) => {
  requireLevel(c, "admin", ONLY_ADMINS);
  const { ids } = await parseBody(c, chatCategoryOrderInput);
  const db = c.var.db;
  const unique = [...new Set(ids)];
  const found = await Promise.all(unique.map((id) => requireCategory(db, id)));
  const now = Date.now();
  const statements: Batch[] = found.map((f, i) =>
    f.kind === "custom"
      ? db.update(schema.chatCategories).set({ position: i * 10, updatedAt: now }).where(eq(schema.chatCategories.id, f.id))
      : db
          .insert(schema.chatCategories)
          .values({ id: f.id, kind: f.kind, name: null, projectId: f.projectId, position: i * 10, createdBy: null, createdAt: now, updatedAt: now, deletedAt: null })
          .onConflictDoUpdate({ target: schema.chatCategories.id, set: { position: i * 10, updatedAt: now, deletedAt: null } }),
  );
  await db.batch(statements as [Batch, ...Batch[]]);
  return c.body(null, 204);
});

/**
 * Sets what a category holds and in what order: text channels and voice channels, each listed top to bottom.
 * A channel put back in its automatic category forgets the choice, so it follows its project or entity again.
 */
categoryRoutes.put("/v1/chat/categories/:id/channels", async (c) => {
  requireLevel(c, "admin", ONLY_ADMINS);
  const body: ChatCategoryPlacement = await parseBody(c, chatCategoryPlacementInput);
  const db = c.var.db;
  const category = await requireCategory(db, c.req.param("id"));
  const text = [...new Set(body.text)];
  const voice = [...new Set(body.voice)];
  const convs = text.length ? await db.select().from(schema.conversations).where(inArray(schema.conversations.id, text)).all() : [];
  const rooms = voice.length
    ? await db
        .select()
        .from(schema.voiceRooms)
        .where(and(inArray(schema.voiceRooms.id, voice), eq(schema.voiceRooms.kind, "lounge"), isNull(schema.voiceRooms.deletedAt)))
        .all()
    : [];
  const convById = new Map(convs.map((r) => [r.id, r]));
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  if (text.some((id) => !convById.has(id) || convById.get(id)?.kind === "dm")) notFound("One of those channels");
  if (voice.some((id) => !roomById.has(id))) notFound("One of those voice channels");
  const statements: Batch[] = [
    ...text.map((id, i) => {
      const conv = convById.get(id) as typeof schema.conversations.$inferSelect;
      const own = textCategoryOf({ ...conv, categoryId: null });
      return db.update(schema.conversations).set({ categoryId: own === category.id ? null : category.id, position: i * 10 }).where(eq(schema.conversations.id, id));
    }),
    ...voice.map((id, i) => {
      const room = roomById.get(id) as typeof schema.voiceRooms.$inferSelect;
      const own = voiceCategoryOf({ ...room, categoryId: null });
      return db.update(schema.voiceRooms).set({ categoryId: own === category.id ? null : category.id, position: i, updatedAt: Date.now() }).where(eq(schema.voiceRooms.id, id));
    }),
  ];
  if (statements.length) await db.batch(statements as [Batch, ...Batch[]]);
  return c.body(null, 204);
});
