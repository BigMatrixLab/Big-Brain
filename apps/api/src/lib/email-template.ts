/*
 * The branded HTML for every email Big-Matrix Ops sends. Callers still write plain text (invites, resets, codes,
 * notifications); the Dispatcher turns that text into this layout when it sends, so each email also keeps a plain-text
 * part and nothing else has to change.
 *
 * Email clients are strict: a table layout, inline styles, no scripts, no web fonts, and an image that is a hosted PNG
 * (many clients block data: images and SVG). The logo is served by the web app at /email/logo.png.
 */

const BRAND = "#08a06f";
/** Darker than the logo green so white text on it reads at 5:1. */
const BUTTON = "#087a56";
const INK = "#15191a";
const MUTED = "#5d6764";
const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO = "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace";

export interface EmailInput {
  subject: string;
  /** The plain-text body the caller wrote. */
  text: string;
  /** The web app's address, for the logo. Without it the logo is left out. */
  appUrl?: string;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);
}

const URL_ONLY = /^(https?:\/\/\S+)$/;
const OPEN_IT = /^Open it:\s*(https?:\/\/\S+)$/i;
const SIGN_IN_CODE = /^(.*?\bcode is\s+)(\d{4,8})\b(.*)$/is;
/** A password or token on a line of its own: long, no spaces, letters and digits. */
const LONE_SECRET = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9]{10,40}$/;

/** Paragraph text: escaped, links made clickable, line breaks kept. */
function inline(text: string): string {
  return escapeHtml(text)
    .replace(/(https?:\/\/[^\s<]+)/g, (url) => `<a href="${url}" style="color:${BUTTON};word-break:break-all;">${url}</a>`)
    .replace(/\n/g, "<br>");
}

function paragraph(html: string): string {
  return `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#2b3331;">${html}</p>`;
}

function codeBox(value: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;"><tr><td style="background:#f0f5f3;border:1px solid #dbe5e1;border-radius:10px;padding:14px 22px;font-family:${MONO};font-size:26px;line-height:32px;font-weight:700;letter-spacing:4px;color:${INK};">${escapeHtml(value)}</td></tr></table>`;
}

/** A bulletproof button: a table cell with the colour, so it shows in Outlook too. */
function button(label: string, url: string): string {
  const href = escapeHtml(url);
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 10px;"><tr>` +
    `<td align="center" bgcolor="${BUTTON}" style="border-radius:10px;background:${BUTTON};">` +
    `<a href="${href}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:${FONT};font-size:15px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">${escapeHtml(label)}</a>` +
    `</td></tr></table>` +
    `<p style="margin:0 0 18px;font-size:12px;line-height:18px;color:${MUTED};">Button not working? Paste this link into your browser:<br><a href="${href}" style="color:${MUTED};word-break:break-all;">${href}</a></p>`
  );
}

/** What the main button says, from what the email is about. */
function buttonLabel(subject: string): string {
  const s = subject.toLowerCase();
  if (s.includes("invited")) return "Set up your account";
  if (s.includes("reset") && s.includes("password")) return "Choose a new password";
  return "Open Big-Matrix Ops";
}

function list(lines: string[]): string {
  const items = lines.map((l) => `<li style="margin:0 0 6px;">${inline(l.replace(/^[-•*]\s+/, ""))}</li>`).join("");
  return `<ul style="margin:0 0 16px;padding:0 0 0 20px;font-size:15px;line-height:24px;color:#2b3331;">${items}</ul>`;
}

/** The body blocks: paragraphs, a list, a code box, a button. */
function bodyHtml(subject: string, text: string): string {
  const blocks = text.replace(/\r\n/g, "\n").trim().split(/\n{2,}/);
  const out: string[] = [];
  for (const raw of blocks) {
    const block = raw.trim();
    if (!block) continue;
    const lines = block.split("\n").map((l) => l.trim());
    // A link on the last line of a paragraph (the Log Book reminder) becomes the button, and the rest stays a paragraph.
    const last = lines[lines.length - 1] ?? "";
    if (lines.length > 1 && URL_ONLY.test(last)) {
      out.push(paragraph(inline(lines.slice(0, -1).join("\n"))), button(buttonLabel(subject), last));
      continue;
    }
    const url = URL_ONLY.exec(block) ?? OPEN_IT.exec(block);
    if (url?.[1]) {
      out.push(button(OPEN_IT.test(block) ? "Open Big-Matrix Ops" : buttonLabel(subject), url[1]));
    } else if (LONE_SECRET.test(block)) {
      out.push(codeBox(block));
    } else if (SIGN_IN_CODE.test(block) && /code/i.test(subject)) {
      const [, before = "", digits = "", after = ""] = SIGN_IN_CODE.exec(block) ?? [];
      out.push(paragraph(inline(before.trim().replace(/\bis$/, "is:"))), codeBox(digits));
      if (after.trim().replace(/^\./, "").trim()) out.push(paragraph(inline(after.trim().replace(/^\.\s*/, ""))));
    } else if (lines.length > 1 && lines.slice(1).every((l) => /^[-•*]\s+/.test(l)) && !/^[-•*]\s+/.test(lines[0] ?? "")) {
      out.push(paragraph(inline(lines[0] ?? "")), list(lines.slice(1)));
    } else if (lines.every((l) => /^[-•*]\s+/.test(l))) {
      out.push(list(lines));
    } else {
      out.push(paragraph(inline(block)));
    }
  }
  return out.join("");
}

/** The page: header with the logo, a card with the message, and a quiet footer. */
export function renderEmailHtml({ subject, text, appUrl }: EmailInput): string {
  const base = (appUrl ?? "").replace(/\/+$/, "");
  const logo = base
    ? `<img src="${escapeHtml(base)}/email/logo.png" width="44" height="47" alt="" style="display:block;border:0;outline:none;text-decoration:none;">`
    : "";
  // The first sentence is what an inbox shows next to the subject.
  const preview = text.replace(/\s+/g, " ").trim().slice(0, 110);
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escapeHtml(subject)}</title></head>` +
    `<body style="margin:0;padding:0;background:#eef2f0;">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preview)}&#8203;&zwnj;&nbsp;&#8203;&zwnj;&nbsp;</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef2f0;"><tr><td align="center" style="padding:32px 14px;">` +
    `<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;font-family:${FONT};">` +
    // Header
    `<tr><td style="padding:0 6px 18px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>` +
    (logo ? `<td style="padding-right:12px;vertical-align:middle;">${logo}</td>` : "") +
    `<td style="vertical-align:middle;font-family:${FONT};"><div style="font-size:19px;line-height:24px;font-weight:700;color:${INK};letter-spacing:-0.01em;">Big-Matrix Ops</div>` +
    `<div style="font-size:12px;line-height:16px;color:${MUTED};">Mission control for work</div></td></tr></table></td></tr>` +
    // Card
    `<tr><td style="background:#ffffff;border:1px solid #dde5e2;border-radius:16px;overflow:hidden;">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="height:4px;line-height:4px;font-size:0;background:${BRAND};border-radius:16px 16px 0 0;">&nbsp;</td></tr>` +
    `<tr><td style="padding:28px 30px 12px;font-family:${FONT};">` +
    `<h1 style="margin:0 0 18px;font-size:22px;line-height:28px;font-weight:700;color:${INK};letter-spacing:-0.01em;">${escapeHtml(subject)}</h1>` +
    bodyHtml(subject, text) +
    `</td></tr></table></td></tr>` +
    // Footer
    `<tr><td style="padding:18px 8px 0;font-family:${FONT};font-size:12px;line-height:18px;color:${MUTED};">` +
    `Sent by Big-Matrix Ops for Big-Matrix Solutions and Big-Matrix R&amp;D Lab. This is an automated message.` +
    `</td></tr></table></td></tr></table></body></html>`
  );
}
