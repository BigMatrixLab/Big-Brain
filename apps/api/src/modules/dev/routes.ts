import { schema } from "@big-brain/db";
import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { type AppEnv, isDev } from "../../env";
import { notFound } from "../../common/errors";

/**
 * Development only. Without a Brevo key, emails (invite links, reset links,
 * sign-in codes) stay in the outbox; this shows them so the flows can be tried locally.
 */
export const routes = new Hono<AppEnv>();

routes.get("/dev/mail", async (c) => {
  if (!isDev(c.env)) notFound("That page");
  const rows = await c.var.db
    .select()
    .from(schema.outbox)
    .where(and(eq(schema.outbox.channel, "email")))
    .orderBy(desc(schema.outbox.createdAt))
    .limit(50)
    .all();
  const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch] ?? ch);
  const linkify = (s: string) => esc(s).replace(/(https?:\/\/[^\s]+)/g, '<a href="$1">$1</a>');
  const items = rows
    .map((r) => {
      const p = r.payload as { subject?: string; text?: string };
      return `<article><header><b>${esc(p.subject ?? "")}</b><span>to ${esc(r.recipient)} · ${new Date(r.createdAt).toISOString()}</span></header><pre>${linkify(p.text ?? "")}</pre></article>`;
    })
    .join("");
  return c.html(
    `<!doctype html><meta charset="utf-8"><title>Dev mailbox</title><style>body{font:14px system-ui;max-width:860px;margin:24px auto;padding:0 16px;background:#f5f5f7;color:#111}article{background:#fff;border-radius:10px;padding:12px 16px;margin:12px 0}header{display:flex;justify-content:space-between;gap:12px}header span{color:#666}pre{white-space:pre-wrap;font:13px ui-monospace,monospace}</style><h1>Dev mailbox</h1><p>The last 50 emails Big-Matrix Ops would have sent. Newest first.</p>${items || "<p>No emails yet.</p>"}`,
  );
});
