import { expect, main, people, setMock, test } from "../fixtures";

// The project hub (docs/01-product/connected-plan.md, Phase 2). Monsoon Sensors: Lead Ayesha, Nadia, Tahmina,
// Admin Rafi, fund "Monsoon Sensors grant". The Log Book mock runs on Wed 18 Nov 2026; Tahmina has approved
// annual leave 17 to 19 Nov, so the clock is pinned to that week for "Team this week".
const MONSOON = "/projects/view/?id=prj_monsoon";
const NOW = "2026-11-18T05:00:00Z";

test.describe("Project hub", () => {
  test("a Superadmin sees the Money tab with the fund and the requests, and each links on", async ({ page }) => {
    await page.goto(MONSOON);
    const tabs = page.getByRole("navigation", { name: "Project sections" });
    await expect(tabs.getByRole("link", { name: "Money" })).toBeVisible();
    await tabs.getByRole("link", { name: "Money" }).click();
    await expect(page).toHaveURL(/tab=money/);

    await expect(main(page).getByRole("region", { name: "Fund totals" })).toBeVisible();
    const funds = main(page).getByRole("list", { name: "Funds" });
    await expect(funds.getByRole("link").first()).toHaveAttribute("href", /\/finance\/fund\/\?id=fund_lab_grant/);

    const requests = main(page).getByRole("list", { name: "Expense requests" });
    await expect(requests.getByRole("listitem").first()).toBeVisible();
    await expect(requests.getByRole("link").first()).toHaveAttribute("href", /\/finance\/requests\/\?id=/);
    await expect(requests.getByText(/Paid|Pending|Approved/).first()).toBeVisible();
  });

  test("a project with no fund shows the empty state and still lists its requests", async ({ page }) => {
    await page.goto("/projects/view/?id=prj_scriptor&tab=money");
    await expect(main(page).getByRole("heading", { name: "No fund linked yet" })).toBeVisible();
    await expect(main(page).getByRole("list", { name: "Expense requests" })).toBeVisible();
  });

  test("a Lead and a Member have no Money tab, and the link falls back to Overview", async ({ page }) => {
    await setMock(page, { viewerId: people.ayesha });
    await page.goto(MONSOON);
    const tabs = page.getByRole("navigation", { name: "Project sections" });
    await expect(tabs.getByRole("link", { name: "Log Book" })).toBeVisible();
    await expect(tabs.getByRole("link", { name: "Money" })).toHaveCount(0);
    await page.goto(`${MONSOON}&tab=money`);
    await expect(main(page).getByRole("heading", { name: "Team this week" })).toBeVisible();
    await expect(main(page).getByRole("list", { name: "Funds" })).toHaveCount(0);
  });

  test("the Log Book tab lists lines that name the project's cards, each reference opens its card", async ({ page }) => {
    await page.goto(`${MONSOON}&tab=logbook`);
    await expect(main(page).getByRole("group", { name: "Weeks to show" })).toBeVisible();
    const card = main(page).getByRole("link", { name: /^MON-\d+$/ }).first();
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute("href", /\/projects\/board\/\?id=prj_monsoon&card=MON-\d+/);
    await expect(main(page).getByRole("link", { name: /^Open Week \d+$/ }).first()).toHaveAttribute("href", /\/logbook\/\?person=usr_.*&week=\d{4}-\d{2}-\d{2}/);

    await main(page).getByRole("group", { name: "Weeks to show" }).getByRole("button", { name: "12 weeks" }).click();
    await expect(main(page).getByRole("group", { name: "Weeks to show" }).getByRole("button", { name: "12 weeks" })).toHaveAttribute("aria-pressed", "true");
    await expect(main(page).getByRole("link", { name: /^MON-\d+$/ }).first()).toBeVisible();
  });

  test("Team this week shows who is off: the type for a Superadmin, 'On leave' for a Member @phone", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto(MONSOON);
    const off = main(page).getByRole("list", { name: "People off this week" });
    await expect(off).toContainText("Tahmina");
    await expect(off).toContainText("Annual");
    await expect(off).toContainText("Tue to Thu");
  });

  test("a Member sees 'On leave' without the type", async ({ page }) => {
    await setMock(page, { viewerId: people.nadia });
    await page.clock.setFixedTime(NOW);
    await page.goto(MONSOON);
    const off = main(page).getByRole("list", { name: "People off this week" });
    await expect(off).toContainText("Tahmina");
    await expect(off).toContainText("On leave");
    await expect(off).not.toContainText("Annual");
  });

  test("Team this week says everyone is in when nobody has leave", async ({ page }) => {
    await page.clock.setFixedTime("2026-12-21T05:00:00Z");
    await page.goto(MONSOON);
    await expect(main(page).getByText("Everyone is in.")).toBeVisible();
  });

  test("Join meeting opens the project's meeting room in Chat", async ({ page }) => {
    await page.goto(MONSOON);
    await main(page).getByRole("link", { name: "Join meeting" }).click();
    await expect(page).toHaveURL(/\/chat\/\?v=/);
    await expect(main(page).getByRole("button", { name: "Join meeting" }).first()).toBeVisible();
  });

  test("a Superadmin sees where the project started, and a Member does not", async ({ page }) => {
    await page.goto(MONSOON);
    const origin = page.getByRole("link", { name: /^Started from funding call / });
    await expect(origin).toBeVisible();
    await expect(origin).toHaveAttribute("href", /\/fund-tracker\/\?card=/);
  });

  test("a Member does not see the funding call", async ({ page }) => {
    await setMock(page, { viewerId: people.nadia });
    await page.goto(MONSOON);
    await expect(page.getByRole("heading", { level: 1, name: "Monsoon Sensors" })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Started from funding call / })).toHaveCount(0);
  });

  test("the fund page links back to its project", async ({ page }) => {
    await page.goto("/finance/fund/?id=fund_lab_grant");
    const link = page.getByRole("link", { name: "Monsoon Sensors" }).first();
    await expect(link).toHaveAttribute("href", /\/projects\/view\/\?id=prj_monsoon/);
  });
});
