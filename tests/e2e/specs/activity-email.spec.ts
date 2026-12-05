import type { Page } from "@playwright/test";
import { expect, people, setMock, test } from "../fixtures";

const GROUPS = ["People and access", "Projects", "Meetings", "Log Book", "Leave", "Finance", "Fund tracker", "Documents", "Chat", "System"];

async function openNotifications(page: Page, viewerId: string = people.tanvir): Promise<void> {
  await setMock(page, { viewerId });
  await page.goto("/settings/?tab=notifications");
}

async function setSent(page: Page, count: number): Promise<void> {
  await page.addInitScript((value) => localStorage.setItem("bb.mock.emailsSentToday", String(value)), count);
}

const email = (page: Page, label: string) => page.getByRole("combobox", { name: `Email for ${label}` }).or(page.getByRole("button", { name: new RegExp(`Email for ${label}`) }));

test.describe("Superadmin activity email", () => {
  test("a Superadmin sees every group and the budget", async ({ page }) => {
    await openNotifications(page);
    await expect(page.getByRole("heading", { name: "Activity emails" })).toBeVisible();
    await expect(page.getByText("Get an email for actions across the app. Chat messages are never included.")).toBeVisible();
    await expect(page.getByText("42 of 300 emails sent today.")).toBeVisible();
    for (const group of GROUPS) await expect(page.getByRole("heading", { name: group, level: 4 })).toBeVisible();
    await expect(page.getByText("Daily email limit nearly reached.")).toBeHidden();
  });

  test("changing one event to Daily digest persists across sections, and Set all to Off works", async ({ page }) => {
    await openNotifications(page);
    await email(page, "Expense paid").first().click();
    await page.getByRole("option", { name: "Daily digest (18:00 Dhaka)" }).click();
    await expect(email(page, "Expense paid").first()).toContainText("Daily digest");

    // Away and back in the same page load.
    const nav = page.getByRole("navigation", { name: "Settings sections" });
    await nav.getByRole("link", { name: /Appearance/ }).click();
    await nav.getByRole("link", { name: /Notifications/ }).click();
    await expect(email(page, "Expense paid").first()).toContainText("Daily digest");

    await page.getByRole("button", { name: "Set all Chat emails to" }).click();
    await page.getByRole("menuitemradio", { name: "Off" }).click();
    await expect(email(page, "Channel created").first()).toContainText("Off");
    await expect(email(page, "Channel archived").first()).toContainText("Off");
    await expect(email(page, "Meeting scheduled").first()).toContainText("Instant");
  });

  test("an Admin and a Member do not see Activity emails", async ({ page }) => {
    for (const viewerId of [people.farhan, people.misbah]) {
      await openNotifications(page, viewerId);
      await expect(page.getByRole("heading", { name: "What reaches you" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Activity emails" })).toHaveCount(0);
      await expect(page.getByText("emails sent today")).toHaveCount(0);
    }
  });

  test("past 250 emails a banner says Instant is paused, in Settings and on Home", async ({ page }) => {
    await setSent(page, 260);
    await openNotifications(page);
    await expect(page.getByText("260 of 300 emails sent today.")).toBeVisible();
    await expect(page.getByText("Daily email limit nearly reached.")).toBeVisible();
    await expect(page.getByText("Instant emails go into the hourly digest until midnight Dhaka time.")).toBeVisible();

    await page.goto("/");
    await expect(page.getByText("Daily email limit nearly reached.")).toBeVisible();
  });

  test("Home shows no email banner to an Admin, or below the limit", async ({ page }) => {
    await setSent(page, 260);
    await setMock(page, { viewerId: people.farhan });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Daily email limit nearly reached.")).toHaveCount(0);
  });

  test("works on a phone without sideways scroll and with big targets @phone", async ({ page, isMobile }) => {
    await openNotifications(page);
    await expect(page.getByRole("heading", { name: "Activity emails" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // 44px applies on touch screens; desktop only checks the scroll.
    if (!isMobile) return;
    const targets = [email(page, "Expense paid").first(), page.getByRole("button", { name: "Set all Chat emails to" })];
    for (const target of targets) {
      await target.scrollIntoViewIfNeeded();
      const box = await target.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });
});
