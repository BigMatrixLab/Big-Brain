import { schema } from "@big-brain/db";
import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { type AppEnv, isDev } from "../../env";
import { notFound } from "../../common/errors";
import { renderEmailHtml } from "../../lib/email-template";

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
  // Locally APP_URL is this API; the logo is served by the web app next to it.
  const appUrl = (c.env.APP_URL ?? "").includes("localhost:8787") ? "http://localhost:3000" : c.env.APP_URL;
  const items = rows
    .map((r) => {
      const p = r.payload as { subject?: string; text?: string };
      const html = renderEmailHtml({ subject: p.subject ?? "", text: p.text ?? "", appUrl });
      return `<article><header><b>${esc(p.subject ?? "")}</b><span>to ${esc(r.recipient)} · ${new Date(r.createdAt).toISOString()}</span></header><iframe title="${esc(p.subject ?? "Email")}" sandbox srcdoc="${esc(html)}" style="width:100%;height:560px;border:0;border-radius:8px;background:#eef2f0"></iframe></article>`;
    })
    .join("");
  return c.html(
    `<!doctype html><meta charset="utf-8"><title>Dev mailbox</title><style>body{font:14px system-ui;max-width:860px;margin:24px auto;padding:0 16px;background:#f5f5f7;color:#111}article{background:#fff;border-radius:10px;padding:12px 16px;margin:12px 0}header{display:flex;justify-content:space-between;gap:12px}header span{color:#666}</style><h1>Dev mailbox</h1><p>The last 50 emails Big-Matrix Ops would have sent. Newest first.</p>${items || "<p>No emails yet.</p>"}`,
  );
});
