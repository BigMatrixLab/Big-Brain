// Guard: Standard work must never change FUI by a pixel (owner rule).
// The snapshots are FUI as it was on main before the Standard v4 redesign. Update them
// with --update-snapshots only for an intended FUI change.
import type { Page } from "@playwright/test";
import { expect, setMock, setTheme, test, people } from "../fixtures";

const ROUTES = [
  "/",
  "/dashboard/",
  "/projects/",
  "/projects/view/?id=prj_scriptor",
  "/projects/board/?id=prj_scriptor",
  "/chat/",
  "/meetings/",
  "/logbook/",
  "/finance/",
  "/documents/",
  "/people/",
  "/notifications/",
  "/settings/",
  // Screens built after 21 Nov: leave, fund tracker, person hub, project hub tabs.
  "/leave/",
  "/leave/?tab=requests",
  "/leave/?tab=settings",
  "/fund-tracker/",
  "/fund-tracker/?card=opp_asr",
  `/people/view/?id=${people.nadia}`,
  `/people/view/?id=${people.nadia}&tab=work`,
  "/projects/view/?id=prj_monsoon&tab=money",
  "/projects/view/?id=prj_monsoon&tab=logbook",
];

/** Screens that need a step after load. Each runs once the page is ready. */
const STEPS: Record<string, { route: string; run: (page: Page) => Promise<void> }> = {
  "command menu with a search": {
    route: "/",
    run: async (page) => {
      await page.keyboard.press("Control+k");
      const dialog = page.getByRole("dialog", { name: "Search" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("combobox").fill("scr");
      await expect(dialog.getByRole("option").first()).toBeVisible();
    },
  },
  "chat with voice channels": {
    route: "/chat/",
    run: async (page) => {
      await expect(page.getByRole("list", { name: "In the voice room, 2" }).first()).toBeVisible();
    },
  },
};

async function shoot(page: Page, route: string, run?: (page: Page) => Promise<void>) {
  await page.clock.install({ time: new Date("2026-11-18T05:00:00Z") });
  await setMock(page, { viewerId: people.tanvir });
  await setTheme(page, "fui", "dark");
  await page.goto(route);
  await expect(page.locator("main").first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15000 });
  if (run) await run(page);
  await page.waitForTimeout(1200);
  // The project tab strip scrolls the active tab into view on a timer, so its offset is not stable on a phone.
  const mask = [page.getByRole("navigation", { name: "Project sections" })];
  await expect(page).toHaveScreenshot({ fullPage: true, animations: "disabled", caret: "hide", maxDiffPixelRatio: 0.002, mask });
}

for (const route of ROUTES) {
  test(`FUI parity ${route} @phone`, async ({ page }) => shoot(page, route));
}

for (const [name, step] of Object.entries(STEPS)) {
  test(`FUI parity ${name} @phone`, async ({ page }) => shoot(page, step.route, step.run));
}

// Tablet portrait and landscape, run inside the desktop project (no @phone tag) by resizing the viewport.
const TABLETS = [
  { name: "tablet-portrait", width: 768, height: 1024 },
  { name: "tablet-landscape", width: 1024, height: 768 },
];

for (const tablet of TABLETS) {
  for (const route of ROUTES) {
    test(`FUI parity ${tablet.name} ${route}`, async ({ page }) => {
      await page.setViewportSize({ width: tablet.width, height: tablet.height });
      await shoot(page, route);
    });
  }
  for (const [name, step] of Object.entries(STEPS)) {
    test(`FUI parity ${tablet.name} ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: tablet.width, height: tablet.height });
      await shoot(page, step.route, step.run);
    });
  }
}
