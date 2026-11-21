// Guard: Standard work must never change FUI by a pixel (owner rule).
// The snapshots are FUI as it was before the Standard v4 redesign. Update them
// with --update-snapshots only for an intended FUI change.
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
];

for (const route of ROUTES) {
  test(`FUI parity ${route} @phone`, async ({ page }) => {
    await page.clock.install({ time: new Date("2026-11-18T05:00:00Z") });
    await setMock(page, { viewerId: people.tanvir });
    await setTheme(page, "fui", "dark");
    await page.goto(route);
    await expect(page.locator("main").first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15000 });
    await page.waitForTimeout(1200);
    await expect(page).toHaveScreenshot({ fullPage: true, animations: "disabled", caret: "hide", maxDiffPixelRatio: 0.002 });
  });
}
