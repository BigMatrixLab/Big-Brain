import { describe, expect, it } from "vitest";
import { escapeHtml, renderEmailHtml } from "../src/lib/email-template";

const APP = "https://ops.example.com";

describe("branded email", () => {
  it("has the logo, the subject as the heading and the brand name", () => {
    const html = renderEmailHtml({ subject: "Hello there", text: "Just a note.", appUrl: `${APP}/` });
    expect(html).toContain(`src="${APP}/email/logo.png"`);
    expect(html).toContain(">Hello there</h1>");
    expect(html).toContain("Big-Matrix Ops");
    expect(html).toContain("<!doctype html>");
  });

  it("leaves the logo out when the web address is unknown", () => {
    expect(renderEmailHtml({ subject: "S", text: "T" })).not.toContain("<img");
  });

  it("turns a link on its own into a button with the right words, and keeps the link below it", () => {
    const invite = renderEmailHtml({ subject: "You are invited to Big-Matrix Ops", text: "Hi A,\n\nOpen this link:\n\nhttps://ops.example.com/invite/?token=abc\n\nBye.", appUrl: APP });
    expect(invite).toContain(">Set up your account</a>");
    expect(invite.match(/https:\/\/ops\.example\.com\/invite\/\?token=abc/g)?.length).toBeGreaterThanOrEqual(2);
    const reset = renderEmailHtml({ subject: "Reset your Big-Matrix Ops password", text: "Open it:\n\nhttps://ops.example.com/reset-password/?token=x", appUrl: APP });
    expect(reset).toContain(">Choose a new password</a>");
    const notice = renderEmailHtml({ subject: "EXP-1 approved", text: "Approved.\n\nOpen it: https://ops.example.com/finance/", appUrl: APP });
    expect(notice).toContain(">Open Big-Matrix Ops</a>");
    const tail = renderEmailHtml({ subject: "Weeks missing", text: "These weeks:\nYou can fill them in.\nhttps://ops.example.com/logbook/", appUrl: APP });
    expect(tail).toContain(">Open Big-Matrix Ops</a>");
    expect(tail).toContain("You can fill them in.");
  });

  it("shows a sign-in code and a temporary password in a box of their own", () => {
    const code = renderEmailHtml({ subject: "Your Big-Matrix Ops sign-in code", text: "Your sign-in code is 482913. It works for 10 minutes.\n" });
    expect(code).toContain(">482913</td>");
    expect(code).toContain("It works for 10 minutes.");
    const temp = renderEmailHtml({ subject: "Your temporary Big-Matrix Ops password", text: "Use this:\n\nQm7Xt3bWk9RzPd\n\nIt works once." });
    expect(temp).toContain(">Qm7Xt3bWk9RzPd</td>");
  });

  it("makes dash lines a list", () => {
    const html = renderEmailHtml({ subject: "S", text: "Weeks:\n- one\n- two" });
    expect(html).toContain("<li");
    expect(html.match(/<li/g)).toHaveLength(2);
  });

  it("escapes anything that looks like markup, in the body and the subject", () => {
    const html = renderEmailHtml({ subject: "<script>alert(1)</script>", text: "Hi <b>x</b> & \"y\"", appUrl: APP });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt; &amp; &quot;y&quot;");
    expect(escapeHtml(`<a href="x">'`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;");
  });
});