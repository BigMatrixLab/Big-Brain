#!/usr/bin/env node
/*
 * Standard v4 page gate (docs/01-product/standard-v4-plan.md, "The check after every page").
 *
 * Needs the built app: `pnpm build` first. Serves apps/web/out the way tests/e2e does (serve.mjs),
 * drives Chromium at 390x844, 768x1024, 1024x768 and 1440x900, in Standard light and dark, and for
 * every page (and state) saves a screenshot, measures overflow, clipped text, small tap targets,
 * missing focus rings, text contrast (text over gradients is sampled from the screenshot pixels) and console or network errors, then appends a pass/fail table
 * to docs/04-design/v4-port-log.md and writes JSON to docs/04-design/v4-gate/<label>.json.
 *
 *   pnpm design:gate -- --mode before                 baseline run, stored as v4-gate/before.json
 *   pnpm design:gate -- --mode compare --label p1     run, diff against before.json, label the run
 *   pnpm design:gate -- --only sign-in,home           a subset of pages (names from the pages file)
 *   pnpm design:gate -- --pages my-pages.json         another pages file (default scripts/design/v4-pages.json)
 *   Other flags: --widths 390,1440  --modes light,dark  --no-log  --no-shots  --port 4792
 *
 * The pages file is { pages: [...], waivers: [{ page, match, rule: small|contrast|focus|clipped, reason, until }] } (a plain array also works).
 * A waiver's page may be one name or an array of names. A waiver turns a named finding into "waived" in the log until the phase that fixes it.
 * A page entry: { name, path, signedIn: true|false, busyOk?: true, expectErrors?: ["substring"], actions?: [...] }. Actions reach a state:
 *   { click: "Name" }  { press: "Control+k" }  { fill: ["Label", "text"] }  { check: "Radio name" }  { waitFor: "css selector" }
 *   { scrollTo: "css selector" }  { hover: "css selector" }  { wait: 500 }  ({ click } matches a button, link, tab or menuitem by its accessible name; add "within": "css selector" to search only inside the first match).
 * A page passes with zero horizontal overflow, zero console errors and, in compare mode, no small
 * targets, focus misses or low-contrast text that the baseline did not already have.
 * Before-mode screenshots are named big-brain-v4-before-<page>-... so they never mix with later ones.
 * Pins the clock (18 Nov 2026) and the viewer (Tanvir) like tests/e2e/specs/zz-fui-parity.spec.ts.
 */
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SS_DIR = "C:\\Users\\mkhan\\OneDrive\\Documents\\Projects\\Audit\\SS";
const LOG = join(root, "docs", "04-design", "v4-port-log.md");
const RESULTS = join(root, "docs", "04-design", "v4-gate");

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const next = args[i + 1];
  return next && !next.startsWith("--") ? next : true;
};
const mode = flag("mode", "run"); // before | compare | run
const label = String(flag("label", mode === "before" ? "before" : new Date().toISOString().slice(0, 16).replace(/[:T]/g, "")));
const port = Number(flag("port", 4792));
const pagesFile = resolve(root, String(flag("pages", "scripts/design/v4-pages.json")));
const only = flag("only", "") ? String(flag("only")).split(",") : null;
const WIDTHS = String(flag("widths", "390,768,1024,1440")).split(",").map(Number);
const HEIGHTS = { 390: 844, 768: 1024, 1024: 768, 1440: 900 };
const MODES = String(flag("modes", "light,dark")).split(",");
const date = new Date().toISOString().slice(0, 10);
const baseURL = `http://127.0.0.1:${port}`;

/* ---------- static server (tests/e2e/serve.mjs) ---------- */

async function up() {
  try {
    return (await fetch(`${baseURL}/sign-in/`)).ok;
  } catch {
    return false;
  }
}

async function startServer() {
  if (await up()) return null;
  if (!existsSync(join(root, "apps", "web", "out", "index.html"))) throw new Error("apps/web/out is missing: run `pnpm build` first");
  const child = spawn(process.execPath, [join(root, "tests", "e2e", "serve.mjs")], { env: { ...process.env, E2E_PORT: String(port) }, stdio: "ignore" });
  for (let i = 0; i < 60; i++) {
    if (await up()) return child;
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill();
  throw new Error("static server did not start");
}

/* ---------- in-page measurements (run inside the browser) ---------- */

function measure(viewportWidth) {
  const label = (el) => {
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join(".") : "";
    return `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${cls ? "." + cls : ""}`;
  };
  const nameOf = (el) => {
    const byId = (el.getAttribute("aria-labelledby") || "").split(/\s+/).map((id) => document.getElementById(id)?.textContent || "").join(" ").trim();
    const text = (el.getAttribute("aria-label") || byId || el.innerText || el.getAttribute("title") || el.getAttribute("placeholder") || el.getAttribute("alt") || el.value || el.id || "").toString().replace(/\s+/g, " ").trim();
    return text.slice(0, 50);
  };
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return null;
    // An open modal makes the page behind it inert: measure only the modal (and its ancestors, for overflow).
    const modal = document.querySelector('[aria-modal="true"]');
    if (el.closest("[inert]") || (modal && !modal.contains(el) && !el.contains(modal))) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const pc = getComputedStyle(p);
      if (pc.display === "none" || pc.visibility === "hidden" || Number(pc.opacity) === 0) return null;
    }
    return r;
  };
  const minSize = viewportWidth >= 1440 ? 24 : 44;
  const out = { overflow: [], clipped: [], ellipsis: 0, small: [], contrast: [], pending: [], pageOverflow: false };

  // Horizontal overflow: the page, then any visible element past the right edge that is not inside a scroller.
  const de = document.documentElement;
  out.pageOverflow = de.scrollWidth > de.clientWidth;
  out.scrollWidth = de.scrollWidth;
  out.clientWidth = de.clientWidth;
  const inScroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return true;
    }
    return false;
  };
  const all = [...document.body.querySelectorAll("*")];
  for (const el of all) {
    const r = visible(el);
    if (!r) continue;
    const cs = getComputedStyle(el);
    if (r.right > de.clientWidth + 1 && !inScroller(el) && cs.position !== "fixed" && !el.closest("svg")) out.overflow.push(`${label(el)} right=${Math.round(r.right)}`);
    // Clipped text: a text container with hidden overflow whose content is wider than its box.
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    // Screen-reader-only text (.bb-sr, sr-only: a 1px box or clip-path inset(50%)) is hidden on purpose, not clipped.
    const srOnly = (r.width <= 1 && r.height <= 1) || cs.clipPath === "inset(50%)" || cs.clip === "rect(0px, 0px, 0px, 0px)";
    if (hasText && !srOnly && (cs.overflowX === "hidden" || cs.overflowX === "clip") && el.scrollWidth > el.clientWidth + 1) {
      if (cs.textOverflow === "ellipsis") out.ellipsis += 1;
      else out.clipped.push(`${label(el)} "${(el.textContent || "").trim().slice(0, 30)}" ${el.scrollWidth}>${el.clientWidth}`);
    } else if (hasText && cs.display !== "inline" && cs.overflowX === "visible" && el.clientWidth > 0 && !el.closest("svg")) {
      // Overflow visible: text that runs past its own box or past the box of the parent that holds it (a narrow chip).
      // Union of the visible text nodes only (screen-reader-only spans are 1px and would stretch the range).
      let left = Infinity;
      let right = -Infinity;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim() || n.parentElement.closest(".bb-sr") || !visible(n.parentElement)) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const nr = range.getBoundingClientRect();
        if (nr.width === 0) continue;
        left = Math.min(left, nr.left);
        right = Math.max(right, nr.right);
      }
      const tr = { left, right, width: right - left };
      let pe = el.parentElement; while (pe && getComputedStyle(pe).display === "contents") pe = pe.parentElement; const par = pe.getBoundingClientRect(); // display: contents has no box
      const wraps = cs.whiteSpace === "normal" || cs.whiteSpace === "pre-wrap";
      // Up to 2px past the box is glyph overhang on wrapped text, not a clip (the Wed chip clip was 2.4px).
      if (right > -Infinity && !["auto", "scroll"].includes(getComputedStyle(el.parentElement).overflowX) && ((!wraps && tr.right > r.right + 2) || tr.right > par.right + 2 || tr.left < par.left - 2)) {
        out.clipped.push(`${label(el)} "${(el.textContent || "").trim().slice(0, 30)}" text ${Math.round(tr.width)}px in box ${Math.round(r.width)}px (overflow visible)`);
      }
    }
  }

  // Small interactive elements.
  const seen = new Set();
  for (const el of document.querySelectorAll('a, button, input, select, textarea, [role="button"], [tabindex]')) {
    if (el.getAttribute("tabindex") === "-1" && !el.matches("a, button, input, select, textarea, [role='button']")) continue;
    if (el.disabled || el.type === "hidden") continue;
    const r = visible(el);
    if (!r) continue;
    if (r.width < minSize || r.height < minSize) {
      const key = `${el.tagName.toLowerCase()}|${nameOf(el)}|${label(el)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.small.push({ key, tag: el.tagName.toLowerCase(), name: nameOf(el), size: `${Math.round(r.width)}x${Math.round(r.height)}` });
    }
  }

  // Contrast of visible text against the nearest opaque background (alpha layers composited, glass = its colour).
  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const cache = new Map();
  const rgba = (value) => {
    if (cache.has(value)) return cache.get(value);
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = "#000";
    canvas.fillStyle = value;
    canvas.fillRect(0, 0, 1, 1);
    const d = canvas.getImageData(0, 0, 1, 1).data;
    // fillRect over transparent black returns premultiplied-free rgba here, so read alpha directly.
    const res = [d[0], d[1], d[2], d[3] / 255];
    cache.set(value, res);
    return res;
  };
  const over = (top, bottom) => {
    const a = top[3] + bottom[3] * (1 - top[3]);
    if (a === 0) return [0, 0, 0, 0];
    return [0, 1, 2].map((i) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a).concat(a);
  };
  const lum = ([r, g, b]) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const backdrop = (el) => {
    let layer = [0, 0, 0, 0];
    let gradient = false;
    const r0 = el.getBoundingClientRect();
    const cx = r0.left + r0.width / 2;
    const cy = r0.top + r0.height / 2;
    let below = el;
    for (let p = el; p; p = p.parentElement) {
      // Absolutely positioned fills behind the text that are not ancestors (sliding glide spans, thumbs).
      if (p !== el) {
        for (const sib of p.children) {
          if (sib === below) continue;
          const sc = getComputedStyle(sib);
          if (sc.position !== "absolute" || Number(sc.opacity) === 0 || sc.display === "none") continue;
          const sr = sib.getBoundingClientRect();
          if (cx < sr.left || cx > sr.right || cy < sr.top || cy > sr.bottom) continue;
          const bg = rgba(sc.backgroundColor);
          layer = over(layer, [bg[0], bg[1], bg[2], bg[3] * Number(sc.opacity)]);
        }
        below = p;
      }
      const cs = getComputedStyle(p);
      if (cs.backgroundImage !== "none" && layer[3] < 1) gradient = true;
      layer = over(layer, rgba(cs.backgroundColor));
      if (layer[3] >= 0.999) break;
    }
    const unresolved = layer[3] < 0.999;
    if (unresolved) layer = over(layer, [255, 255, 255, 1]);
    return { layer, gradient, unresolved };
  };
  const seenText = new Set();
  for (const el of all) {
    if (!el.matches(":not(script):not(style)")) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(" ");
    if (!own || !visible(el) || el.getBoundingClientRect().width <= 2 || el.getBoundingClientRect().height <= 2 || el.closest("svg, [disabled], [aria-disabled='true']")) continue;
    const cs = getComputedStyle(el);
    let opacity = 1;
    for (let p = el; p; p = p.parentElement) opacity *= Number(getComputedStyle(p).opacity);
    const { layer, gradient, unresolved } = backdrop(el);
    if (unresolved) {
      // Text over a gradient or image with no opaque colour behind it: sampled from the screenshot afterwards.
      const tr = el.getBoundingClientRect();
      const f0 = rgba(cs.color);
      out.pending.push({ key: `${el.tagName.toLowerCase()}|${own.slice(0, 40)}`, text: own.slice(0, 40), rect: { x: tr.left + scrollX, y: tr.top + scrollY, w: tr.width, h: tr.height }, fg: [f0[0], f0[1], f0[2], f0[3] * opacity], need: (parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && Number(cs.fontWeight) >= 700)) ? 3 : 4.5 });
      continue;
    }
    const fg0 = rgba(cs.color);
    const fg = over([fg0[0], fg0[1], fg0[2], fg0[3] * opacity], layer);
    const ratio = (Math.max(lum(fg), lum(layer)) + 0.05) / (Math.min(lum(fg), lum(layer)) + 0.05);
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    const need = large ? 3 : 4.5;
    if (ratio < need) {
      const key = `${el.tagName.toLowerCase()}|${own.slice(0, 40)}`;
      if (seenText.has(key)) continue;
      seenText.add(key);
      out.contrast.push({ key, text: own.slice(0, 40), ratio: Math.round(ratio * 100) / 100, need, gradient });
    }
  }
  return out;
}


/* Samples the real pixels behind text that has no opaque CSS background (gradient or glass over an image). */
async function sampleContrast(page, buffer, pending) {
  if (!pending.length) return { checked: 0, low: [], failed: 0 };
  return page.evaluate(
    async ({ b64, pending }) => {
      const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
      const bmp = await createImageBitmap(blob);
      const cv = document.createElement("canvas");
      cv.width = bmp.width;
      cv.height = bmp.height;
      const cx = cv.getContext("2d", { willReadFrequently: true });
      cx.drawImage(bmp, 0, 0);
      const lum = ([r, g, b]) => {
        const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const res = { checked: 0, low: [], failed: 0 };
      for (const p of pending) {
        const x = Math.max(0, Math.floor(p.rect.x));
        const y = Math.max(0, Math.floor(p.rect.y));
        const w = Math.min(bmp.width - x, Math.ceil(p.rect.w));
        const h = Math.min(bmp.height - y, Math.ceil(p.rect.h));
        if (w < 2 || h < 2) { res.offscreen = (res.offscreen ?? 0) + 1; continue; }
        const d = cx.getImageData(x, y, w, h).data;
        // Most common colour in the box, ignoring pixels near the text colour (glyph edges). When nearly every pixel is
        // near the text colour the background is the text colour itself (ratio about 1), so count everything then.
        const tally = (skipNear) => {
          const counts = new Map();
          for (let i = 0; i < d.length; i += 4) {
            if (skipNear && Math.abs(d[i] - p.fg[0]) + Math.abs(d[i + 1] - p.fg[1]) + Math.abs(d[i + 2] - p.fg[2]) < 90) continue;
            const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
            const c = counts.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
            c.n += 1; c.r += d[i]; c.g += d[i + 1]; c.b += d[i + 2];
            counts.set(k, c);
          }
          let top = null;
          for (const c of counts.values()) if (!top || c.n > top.n) top = c;
          return top;
        };
        let best = tally(true);
        if (!best || best.n < 6) best = tally(false);
        if (!best) { res.failed += 1; continue; }
        const bg = [best.r / best.n, best.g / best.n, best.b / best.n];
        const a = p.fg[3];
        const fg = [0, 1, 2].map((i) => p.fg[i] * a + bg[i] * (1 - a));
        const ratio = (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05);
        res.checked += 1;
        if (ratio < p.need) res.low.push({ key: p.key, text: p.text, ratio: Math.round(ratio * 100) / 100, need: p.need, gradient: true, sampled: true });
      }
      return res;
    },
    { b64: buffer.toString("base64"), pending },
  );
}

/* ---------- actions ---------- */

async function runActions(page, actions = []) {
  for (const a of actions) {
    if (a.hover) await page.locator(a.hover).first().hover();
    else if (a.click) {
      // { click: "Name", within: "css" } looks only inside the first element that matches (a message's own tools, for one).
      const scope = a.within ? page.locator(a.within).first() : page;
      await scope.getByRole("button", { name: a.click }).or(scope.getByRole("link", { name: a.click })).or(scope.getByRole("tab", { name: a.click })).or(scope.getByRole("menuitem", { name: a.click })).first().click();
    }
    else if (a.check) await page.getByRole("radio", { name: a.check }).first().check({ force: true });
    else if (a.press) await page.keyboard.press(a.press);
    else if (a.fill) await page.getByLabel(a.fill[0]).first().fill(a.fill[1]);
    else if (a.waitFor) await page.waitForSelector(a.waitFor, { state: "visible", timeout: 10000 });
    else if (a.scrollTo) await page.locator(a.scrollTo).first().scrollIntoViewIfNeeded();
    else if (a.wait) await page.waitForTimeout(a.wait);
    await page.waitForTimeout(250);
  }
}

async function focusMisses(page) {
  const misses = [];
  await page.evaluate(() => document.body.focus());
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const noOutline = cs.outlineStyle === "none" || parseFloat(cs.outlineWidth) === 0;
      const noShadow = cs.boxShadow === "none";
      const name = (el.getAttribute("aria-label") || el.innerText || el.getAttribute("placeholder") || el.id || "").toString().replace(/\s+/g, " ").trim().slice(0, 40);
      return { tag: el.tagName.toLowerCase(), name, miss: noOutline && noShadow && r.width > 0, key: `${el.tagName.toLowerCase()}|${name}` };
    });
    if (info?.miss && !misses.some((m) => m.key === info.key)) misses.push(info);
  }
  return misses;
}

/* ---------- main ---------- */

function shotPath(name, width, themeMode) {
  mkdirSync(SS_DIR, { recursive: true });
  const prefix = mode === "before" ? "before-" : "";
  const base = `big-brain-v4-${prefix}${name}-${width}-${themeMode}-${date}`;
  let file = join(SS_DIR, `${base}.png`);
  for (let n = 2; existsSync(file); n++) file = join(SS_DIR, `${base}-${n}.png`);
  return file;
}

const pagesDoc = JSON.parse(readFileSync(pagesFile, "utf8"));
const waivers = Array.isArray(pagesDoc) ? [] : (pagesDoc.waivers ?? []); // { page, match, rule: small|contrast|focus, reason, until }
const pages = (Array.isArray(pagesDoc) ? pagesDoc : pagesDoc.pages).filter((p) => !only || only.includes(p.name));
if (!pages.length) throw new Error("no pages to run");
const beforeFile = join(RESULTS, "before.json");
const before = mode === "compare" && existsSync(beforeFile) ? JSON.parse(readFileSync(beforeFile, "utf8")) : null;
if (mode === "compare" && !before) console.warn("No before.json found: every issue counts as new. Run `--mode before` on a clean build first.");

const server = await startServer();
const browser = await chromium.launch();
const rows = [];
try {
  for (const width of WIDTHS) {
    for (const themeMode of MODES) {
      const context = await browser.newContext({ viewport: { width, height: HEIGHTS[width] ?? 900 }, timezoneId: "Asia/Dhaka", locale: "en-GB", serviceWorkers: "block", baseURL });
      for (const spec of pages) {
        const page = await context.newPage();
        const errors = [];
        // "Failed to load resource" repeats the http line below; the static server has no Next RSC prefetch files (__next.*.txt), so those 404s are not app errors.
        page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && errors.push(`console: ${m.text().slice(0, 140)}`));
        page.on("pageerror", (e) => errors.push(`pageerror: ${String(e.message).slice(0, 140)}`));
        // Next cancels its own route prefetches when a page unloads or focus moves; that is not an error.
        page.on("requestfailed", (r) => !String(r.failure()?.errorText).includes("ERR_ABORTED") && errors.push(`failed: ${r.url().slice(0, 100)} ${r.failure()?.errorText ?? ""}`));
        page.on("response", (r) => r.status() >= 400 && !r.url().includes("__next.") && errors.push(`http ${r.status()}: ${r.url().slice(0, 100)}`));
        await page.clock.install({ time: new Date("2026-11-18T05:00:00Z") });
        await page.addInitScript(
          ({ signedIn, themeMode }) => {
            localStorage.setItem("bb.mock", JSON.stringify({ viewerId: "usr_tanvir", scenario: "normal", delayMs: 0 }));
            localStorage.setItem("bb.theme", "standard");
            localStorage.setItem("bb.mode", themeMode);
            // The context shares localStorage between pages, so a signed-out page must not leak its session.
            if (signedIn) localStorage.removeItem("bb.mock.session");
            else localStorage.setItem("bb.mock.session", "signed-out");
          },
          { signedIn: spec.signedIn !== false, themeMode },
        );
        const row = { page: spec.name, path: spec.path, width, mode: themeMode, errors: [], notes: [] };
        try {
          await page.goto(spec.path);
          await page.waitForSelector("main, form, h1", { state: "visible", timeout: 15000 });
          // A page that shows a busy state on purpose (the gallery's busy specimens) sets "busyOk": true.
          if (!spec.busyOk) await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 15000 });
          await runActions(page, spec.actions);
          await page.waitForTimeout(1000);
          const m = await page.evaluate(measure, width);
          row.measures = m;
          const shotOpts = { fullPage: true, animations: "disabled", caret: "hide" };
          if (!flag("no-shots", false)) {
            row.shot = shotPath(spec.name, width, themeMode);
            shotOpts.path = row.shot;
          }
          const buffer = await page.screenshot(shotOpts);
          const sampled = await sampleContrast(page, buffer, m.pending);
          m.contrast.push(...sampled.low);
          m.sampled = sampled.checked;
          m.unverified = sampled.failed;
          m.offscreen = sampled.offscreen ?? 0;
          delete m.pending;
          // Tab last: focus moves scroll and open hover cards, which would spoil the screenshot.
          row.focus = await focusMisses(page);
        } catch (e) {
          row.notes.push(`run failed: ${String(e.message).split("\n")[0]}`);
        }
        // "expectErrors": substrings of errors a page causes on purpose (the gallery's broken-photo avatar).
        row.errors = [...new Set(errors)].filter((e) => !(spec.expectErrors ?? []).some((s) => e.includes(s)));
        await page.close();
        rows.push(row);
        process.stdout.write(`${spec.name} ${width} ${themeMode}\n`);
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
  server?.kill();
}

/* ---------- diff, tables, files ---------- */

const keyOf = (r) => `${r.page}|${r.width}|${r.mode}`;
const baseline = new Map((before?.rows ?? []).map((r) => [keyOf(r), r]));
// React useId values (#_r_d1_-tab-board, #bb_r_ar_) shift whenever a component gains a hook, so they are not part of an identity.
const stable = (k) => String(k).replace(/#[\w-]*?_?r_[0-9a-z]+_[\w-]*/gi, "#id");
for (const r of rows) {
  const m = r.measures;
  const b = baseline.get(keyOf(r));
  const small = m?.small ?? [];
  const smallNew = b ? small.filter((s) => !(b.measures?.small ?? []).some((o) => stable(o.key) === stable(s.key))) : small;
  const focusNew = b ? (r.focus ?? []).filter((f) => !(b.focus ?? []).some((o) => stable(o.key) === stable(f.key))) : (r.focus ?? []);
  const contrast = m?.contrast ?? [];
  const contrastNew = b
    ? contrast.filter((c) => {
        const o = (b.measures?.contrast ?? []).find((x) => x.key === c.key);
        return !o || c.ratio < o.ratio - 0.25;
      })
    : contrast;
  const overflow = (m?.pageOverflow ? 1 : 0) + (m?.overflow?.length ?? 0);
  const onPage = (w) => (Array.isArray(w.page) ? w.page.includes(r.page) : w.page === r.page);
  const waivedIn = (rule, items, text) => items.filter((i) => waivers.some((w) => onPage(w) && w.rule === rule && String(text(i)).includes(w.match)));
  const wSmall = waivedIn("small", smallNew, (i) => i.name + i.key);
  const wContrast = waivedIn("contrast", contrastNew, (i) => i.text);
  const wFocus = waivedIn("focus", focusNew, (i) => i.name);
  r.waived = [...wSmall, ...wContrast, ...wFocus].map((i) => i.key);
  const keep = (items, gone) => items.filter((i) => !gone.includes(i));
  const smallLeft = keep(smallNew, wSmall);
  const contrastLeft = keep(contrastNew, wContrast);
  const focusLeft = keep(focusNew, wFocus);
  const clipKey = (c) => stable(c.replace(/ \d+>\d+$| text \d+px in box \d+px \(overflow visible\)/, ""));
  const clipped = m?.clipped ?? [];
  const clippedFresh = b ? clipped.filter((c) => !(b.measures?.clipped ?? []).some((o) => clipKey(o) === clipKey(c))) : clipped;
  const wClipped = clippedFresh.filter((c) => waivers.some((w) => onPage(w) && w.rule === "clipped" && c.includes(w.match)));
  r.waived.push(...wClipped);
  const clippedNew = keep(clippedFresh, wClipped);
  r.summary = { overflow, small: small.length, smallNew: smallLeft.length, focus: (r.focus ?? []).length, focusNew: focusLeft.length, contrast: contrast.length, contrastNew: contrastLeft.length, clipped: clipped.length, clippedNew: clippedNew.length, waived: r.waived.length, unverified: m?.unverified ?? 0, verified: m?.sampled ?? 0, errors: r.errors.length };
  r.new = { small: smallLeft, focus: focusLeft, contrast: contrastLeft, clipped: clippedNew };
  const strict = mode === "compare" || mode === "run";
  r.result = mode === "before" ? "baseline" : r.notes.length || overflow || r.errors.length || (strict && (smallLeft.length || focusLeft.length || contrastLeft.length || clippedNew.length)) ? "FAIL" : "pass";
}

mkdirSync(RESULTS, { recursive: true });
writeFileSync(join(RESULTS, `${label}.json`), JSON.stringify({ mode, label, date, rows }, null, 2));

const cell = (n, nw) => (mode === "compare" && before ? `${n} (${nw} new)` : String(n));
let md = `\n## ${mode} run \`${label}\` (${date})\n\n`;
for (const name of [...new Set(rows.map((r) => r.page))]) {
  md += `### ${name}\n\n| page | width | mode | overflow | clipped text | small targets | focus misses | low contrast | console errors | waived | result |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n`;
  for (const r of rows.filter((x) => x.page === name)) {
    const s = r.summary;
    md += `| ${r.page} | ${r.width} | ${r.mode} | ${s.overflow} | ${cell(s.clipped, s.clippedNew)} | ${cell(s.small, s.smallNew)} | ${cell(s.focus, s.focusNew)} | ${cell(s.contrast, s.contrastNew)} | ${s.errors} | ${s.waived} | ${r.result} |\n`;
  }
  md += "\n";
}
const waivedRows = rows.filter((r) => r.waived?.length);
if (waivedRows.length) {
  md += "Waived findings (counted in the waived column, not in pass or fail):\n\n";
  for (const w of waivers) md += `- ${w.page}, ${w.rule}, "${w.match}": ${w.reason} (until ${w.until})\n`;
  md += "\n";
}
if (!flag("no-log", false)) {
  if (!existsSync(LOG)) writeFileSync(LOG, "# Standard v4 port log\n\nPass or fail per page from `pnpm design:gate` (scripts/design/v4-gate.mjs). Detail: `docs/04-design/v4-gate/<label>.json`.\n");
  appendFileSync(LOG, md);
}

const failed = rows.filter((r) => r.result === "FAIL");
console.log(md);
console.log(`${rows.length} checks, ${failed.length} failed. Results: docs/04-design/v4-gate/${label}.json`);
if (failed.length && mode !== "before") process.exitCode = 1;
