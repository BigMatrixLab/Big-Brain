import { expect, main, test } from "../fixtures";

// Dashboard drill-down (docs/01-product/connected-plan.md, Phase 4). Every number is read from the page, never typed in.
// The Dashboard and Log Book mocks run on Wed 18 Nov 2026 while the Meetings and Projects mocks follow the real clock,
// so the clock is pinned to the fixture day (as cross-module.spec.ts does). The mock Dashboard keeps its own Log Book
// and meeting fixtures, so those two numbers cannot be compared with the lists; the real API reads one source for both.
const NOW = "2026-11-18T05:00:00Z";

test.describe("Dashboard drill-down", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(NOW);
  });

  test("Log Book submitted opens the team grid for that week, filtered, and the chip clears it", async ({ page }) => {
    await page.goto("/dashboard/");
    const link = main(page).getByRole("link", { name: /logs submitted this week, open the list/ });
    await link.click();

    await expect(page).toHaveURL(/\/logbook\/team\/\?week=\d{4}-\d{2}-\d{2}&status=submitted$/);
    const chips = main(page).getByRole("group", { name: "Active Log Book filters" });
    await expect(chips).toContainText("Submitted");
    const people = main(page).getByRole("grid").getByRole("rowheader");
    // The grid's own "Submitted this week" number counts the same people the filter keeps.
    const stat = main(page).locator(".bb-stat").filter({ hasText: "Submitted this week" }).locator(".bb-stat__value");
    const submitted = Number(/^\d+/.exec((await stat.textContent()) ?? "")?.[0]);
    expect(submitted).toBeGreaterThan(0);
    await expect(people).toHaveCount(submitted);

    await chips.getByRole("button", { name: /remove/i }).click();
    await expect(page).not.toHaveURL(/status=/);
    await expect(chips).toHaveCount(0);
    await expect.poll(() => people.count()).toBeGreaterThan(submitted);
  });

  test("a project's overdue number opens its board filtered to overdue cards, and the count matches", async ({ page }) => {
    await page.goto("/dashboard/");
    const link = main(page).getByRole("link", { name: /\d+ overdue cards in .+, open the board/ }).first();
    const overdue = Number(/^(\d+) overdue/.exec((await link.getAttribute("aria-label")) ?? "")?.[1]);
    expect(overdue).toBeGreaterThan(0);
    await link.click();

    await expect(page).toHaveURL(/\/projects\/board\/\?id=[^&]+&filter=overdue$/);
    const chips = main(page).getByRole("group", { name: "Active card filters" });
    await expect(chips).toContainText("Overdue");
    await expect(main(page).getByRole("status").filter({ hasText: /Showing \d+ of \d+ cards/ })).toContainText(`Showing ${overdue} of`);

    await chips.getByRole("button", { name: "Clear all" }).click();
    await expect(page).not.toHaveURL(/filter=/);
    await expect(chips).toContainText("No filters applied");
  });

  test("Meetings opens every meeting in the next 7 days, and the chip clears the filter", async ({ page }) => {
    await page.goto("/dashboard/");
    await main(page).getByRole("link", { name: /^\d+ meetings?, open the list$/ }).click();

    await expect(page).toHaveURL(/\/meetings\/\?filter=next7$/);
    const chips = main(page).getByRole("group", { name: "Active meeting filters" });
    await expect(chips).toContainText("Every meeting, today and the next 7 days");
    await expect(main(page).locator('section[aria-labelledby^="day-"] li').first()).toBeVisible();

    await chips.getByRole("button", { name: /remove/i }).click();
    await expect(page).not.toHaveURL(/filter=/);
    await expect(chips).toHaveCount(0);
  });

  test("Team and Active projects open their lists with the status in the address", async ({ page }) => {
    await page.goto("/dashboard/");
    await main(page).getByRole("link", { name: /active people?, open the list/ }).click();
    await expect(page).toHaveURL(/\/people\/\?status=active$/);
    await expect(main(page).getByRole("combobox", { name: "Status" })).toHaveText("Active");

    await page.goto("/dashboard/");
    await main(page).getByRole("link", { name: /active projects?, open the list/ }).click();
    await expect(page).toHaveURL(/\/projects\/\?status=active$/);
    await expect(main(page).getByRole("group", { name: "Project status" }).getByRole("button", { name: "Active" })).toHaveAttribute("aria-pressed", "true");
  });

  test("Approvals waiting opens the Approvals tab", async ({ page }) => {
    await page.goto("/dashboard/");
    await main(page).getByRole("link", { name: /requests? waiting, open the list/ }).click();
    await expect(page).toHaveURL(/\/finance\/requests\/\?tab=approvals$/);
    await expect(main(page).getByRole("tab", { name: /Approvals/ })).toHaveAttribute("aria-selected", "true");
  });
});
