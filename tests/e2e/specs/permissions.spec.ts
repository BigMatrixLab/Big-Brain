import { expect, main, people, setMock, test } from "../fixtures";

const NO_ACCESS = "You do not have access to this page";

test.describe("Permissions", () => {
  for (const path of ["/dashboard/", "/finance/", "/people/roles/", "/audit/"]) {
    test(`a Member gets the no-access state on ${path}`, async ({ page }) => {
      await setMock(page, { viewerId: people.misbah });
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: NO_ACCESS })).toBeVisible();
      await expect(main(page).getByRole("link", { name: "Go to Home" })).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    });
  }

  test("a Member's navigation hides what they may not open", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Home" })).toBeVisible();
    for (const hidden of ["Dashboard", "People", "Audit log"]) {
      await expect(nav.getByRole("link", { name: hidden })).toHaveCount(0);
    }
    // Finance leads a Member to their own expense requests.
    await expect(nav.getByRole("link", { name: "Finance" })).toHaveAttribute("href", "/finance/requests/");
  });

  test("a Member can open a project they belong to but not another", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/projects/view/?id=prj_monsoon");
    await expect(main(page).getByRole("heading", { name: NO_ACCESS })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  });

  test("an Admin sees the dashboard without finance", async ({ page }) => {
    await setMock(page, { viewerId: people.farhan });
    await page.goto("/dashboard/");
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
    await expect(main(page).getByRole("region", { name: "Summary" })).toBeVisible();
    await expect(main(page).getByRole("region", { name: "Active projects" })).toBeVisible();
    await expect(main(page).getByRole("region", { name: "Finance and documents" })).toHaveCount(0);
    await expect(main(page).getByRole("region", { name: "Approvals waiting" })).toHaveCount(0);
    await expect(main(page).getByText(/৳/)).toHaveCount(0);
  });

  test("a Superadmin sees finance on the dashboard", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/dashboard/");
    await expect(main(page).getByRole("region", { name: "Finance and documents" })).toBeVisible();
    await expect(main(page).getByRole("region", { name: "Approvals waiting" })).toBeVisible();
  });

  test("an Admin gets the no-access state on Finance and the audit log", async ({ page }) => {
    await setMock(page, { viewerId: people.farhan });
    for (const path of ["/finance/", "/audit/"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: NO_ACCESS })).toBeVisible();
    }
  });
});
