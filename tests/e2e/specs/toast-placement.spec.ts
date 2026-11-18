import type { Locator } from "@playwright/test";
import { expect, main, people, setMock, test } from "../fixtures";

type Box = { x: number; y: number; width: number; height: number };

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function box(locator: Locator): Promise<Box> {
  const found = await locator.boundingBox();
  if (!found) throw new Error("Element has no bounding box");
  return found;
}

/** The smallest box around all of these. */
function union(boxes: Box[]): Box {
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

test.describe("Toast placement", () => {
  test("a toast never covers the toolbar's Help button or the phone tab bar @phone", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/notifications/");
    await expect(page.getByRole("heading", { level: 1, name: "Notifications" })).toBeVisible();

    await main(page).getByRole("button", { name: "Mark all read" }).click();

    // The toast: its announced text, Undo and Dismiss.
    const message = page.getByRole("status").filter({ hasText: /notifications? marked read/ });
    const undo = page.getByRole("button", { name: "Undo" });
    const dismiss = page.getByRole("button", { name: "Dismiss" });
    await expect(message).toBeVisible();
    await expect(undo).toBeVisible();

    // Only what happened is announced: the buttons sit outside the live text.
    await expect(message.getByRole("button")).toHaveCount(0);

    // Let the entry transition settle before measuring.
    const measure = async () => union([await box(message), await box(undo), await box(dismiss)]);
    await expect(async () => {
      const first = await measure();
      await page.waitForTimeout(100);
      expect(await measure()).toEqual(first);
    }).toPass();
    const toast = await measure();

    const width = page.viewportSize()?.width ?? 0;
    if (width >= 768) {
      const help = page.getByRole("button", { name: "Help" });
      await expect(help).toBeVisible();
      expect(overlaps(toast, await box(help))).toBe(false);
      const toolbar = page.getByRole("banner");
      expect(toast.y).toBeGreaterThanOrEqual((await box(toolbar)).y + (await box(toolbar)).height);
    } else {
      const tabBar = page.getByRole("navigation", { name: "Main" });
      await expect(tabBar).toBeVisible();
      const bar = await box(tabBar);
      expect(overlaps(toast, bar)).toBe(false);
      expect(toast.y + toast.height).toBeLessThanOrEqual(bar.y);
      expect(toast.x).toBeGreaterThanOrEqual(0);
      expect(toast.x + toast.width).toBeLessThanOrEqual(width);
    }
  });
});
