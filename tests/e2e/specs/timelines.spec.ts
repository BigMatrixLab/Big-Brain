import { expect, main, people, setMock, test } from "../fixtures";

// Activity timelines (docs/01-product/connected-plan.md, Phase 4). In the mock, Monsoon Sensors has 67 events for a
// Superadmin (30 on the first page) and Tanvir has 36 of his own; Nadia's profile shows finance events to a
// Superadmin and the person only.
const MONSOON = "/projects/view/?id=prj_monsoon&tab=activity";

test.describe("Timelines", () => {
  test("the project Activity tab groups events by day, links cards, and Load older adds the next page", async ({ page }) => {
    await page.goto(MONSOON);
    await expect(main(page).getByRole("heading", { name: "Activity", level: 2 })).toBeVisible();
    const days = main(page).getByRole("region").filter({ has: page.getByRole("heading", { level: 3 }) });
    await expect(days.first()).toBeVisible();
    await expect(main(page).getByRole("heading", { level: 3 }).first()).toHaveText(/^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2} \d{4}$/);
    await expect(main(page).getByRole("link", { name: /MON-\d+/ }).first()).toHaveAttribute("href", /\/projects\/board\/\?id=prj_monsoon&card=MON-\d+/);
    await expect(main(page).locator("time[title]").first()).toHaveAttribute("title", /\d{4}/);

    const rows = main(page).locator("ol > li");
    await expect(rows).toHaveCount(30);
    await main(page).getByRole("button", { name: "Load older" }).click();
    await expect(rows).toHaveCount(60);
    await main(page).getByRole("button", { name: "Load older" }).click();
    await expect(rows).toHaveCount(67);
    await expect(main(page).getByRole("button", { name: "Load older" })).toHaveCount(0);
  });

  test("a Superadmin's project Activity includes the project's expense requests; a member's does not", async ({ page }) => {
    await page.goto(MONSOON);
    await main(page).getByRole("button", { name: "Load older" }).click();
    await main(page).getByRole("button", { name: "Load older" }).click();
    await expect(main(page).getByText(/expense request EXP-/).first()).toBeVisible();

    await setMock(page, { viewerId: people.nadia });
    await page.goto(MONSOON);
    await expect(main(page).locator("ol > li").first()).toBeVisible();
    await expect(main(page).getByText(/expense request EXP-/)).toHaveCount(0);
  });

  test("a person's own profile has an Activity tab with their events and Load older", async ({ page }) => {
    await setMock(page, { viewerId: people.nadia });
    await page.goto(`/people/view/?id=${people.nadia}`);
    const tabs = page.getByRole("tablist", { name: "Person sections" });
    await tabs.getByRole("tab", { name: "Activity" }).click();
    await expect(page).toHaveURL(/tab=activity/);
    await expect(main(page).getByRole("heading", { name: "Activity", level: 2 })).toBeVisible();
    await expect(main(page).locator("ol > li").first()).toBeVisible();
    await expect(main(page).getByText(/expense request EXP-/).first()).toBeVisible();
  });

  test("a Superadmin opens Tanvir's Activity tab and pages through it", async ({ page }) => {
    await page.goto(`/people/view/?id=${people.tanvir}&tab=activity`);
    const rows = main(page).locator("ol > li");
    await expect(rows).toHaveCount(30);
    await main(page).getByRole("button", { name: "Load older" }).click();
    await expect(rows).toHaveCount(36);
  });

  test("an Admin sees cards only on someone else's profile", async ({ page }) => {
    await setMock(page, { viewerId: people.rafi });
    await page.goto(`/people/view/?id=${people.nadia}&tab=activity`);
    await expect(main(page).locator("ol > li").first()).toBeVisible();
    await expect(main(page).getByText(/expense request EXP-|requested leave/)).toHaveCount(0);
  });

  test("the empty state shows when there is no activity", async ({ page }) => {
    await setMock(page, { scenario: "empty" });
    await page.goto(MONSOON);
    await expect(main(page).getByRole("heading", { name: "No activity yet" })).toBeVisible();
    await expect(main(page).getByRole("link", { name: "Open board" })).toBeVisible();
  });
});
