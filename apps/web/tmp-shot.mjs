import { chromium } from "@playwright/test";

const browser = await chromium.launch({ channel: "msedge" });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => {
  localStorage.setItem("bb.theme", "fui");
  localStorage.setItem("bb.mode", "dark");
});
const page = await ctx.newPage();
await page.goto("http://localhost:3000/dashboard/", { waitUntil: "networkidle" });
await page.waitForTimeout(1200);
await page.screenshot({ path: "tmp-card-color.png" });
await browser.close();
