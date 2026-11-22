import { chooseOption, expect, main, people, setMock, test } from "../fixtures";

/** Three main pages, with what their empty and error states say. */
const PAGES = [
  {
    path: "/projects/",
    title: "Projects",
    empty: { heading: "You are not in any projects yet", action: { role: "link", name: "Open Chat" } },
    error: "Could not load projects",
  },
  {
    path: "/finance/requests/",
    title: "Expense requests",
    empty: { heading: "No expense requests yet", action: { role: "button", name: "New request" } },
    error: "Could not load requests",
  },
  {
    path: "/notifications/",
    title: "Notifications",
    empty: { heading: "No notifications yet", action: { role: "link", name: "Open notification settings" } },
    error: "Notifications did not load",
  },
] as const;

test.describe("Empty and error states", () => {
  for (const pageInfo of PAGES) {
    test(`${pageInfo.title}: empty lists explain themselves and offer an action @phone`, async ({ page }) => {
      await setMock(page, { viewerId: people.misbah, scenario: "empty" });
      await page.goto(pageInfo.path);
      await expect(page.getByRole("heading", { level: 1, name: pageInfo.title })).toBeVisible();
      await expect(main(page).getByRole("heading", { name: pageInfo.empty.heading })).toBeVisible();
      await expect(main(page).getByRole(pageInfo.empty.action.role, { name: pageInfo.empty.action.name }).last()).toBeVisible();
      await expect(main(page).getByRole("button", { name: "Retry" })).toHaveCount(0);
    });

    test(`${pageInfo.title}: a server error says so and Retry loads again`, async ({ page }) => {
      await setMock(page, { viewerId: people.misbah, scenario: "error" });
      await page.goto(pageInfo.path);
      await expect(page.getByRole("heading", { level: 1, name: pageInfo.title })).toBeVisible();
      await expect(main(page).getByRole("heading", { name: pageInfo.error })).toBeVisible();
      await expect(main(page).getByText("The server could not answer. Try again in a moment.")).toBeVisible();

      const retry = main(page).getByRole("button", { name: "Retry" });
      await expect(retry).toBeVisible();
      await retry.click();
      // Still failing on the error scenario, so the error comes back rather than a blank page.
      await expect(main(page).getByRole("heading", { name: pageInfo.error })).toBeVisible();
      await expect(main(page).getByRole("button", { name: "Retry" })).toBeVisible();
    });
  }

  test("switching the mock back to normal data replaces the error with the list", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah, scenario: "error" });
    await page.goto("/projects/");
    await expect(main(page).getByRole("heading", { name: "Could not load projects" })).toBeVisible();

    await page.getByRole("button", { name: "Help" }).press("Enter");
    await page.getByRole("menuitem", { name: /Mock data panel/ }).press("Enter");
    await chooseOption(page, page.getByRole("region", { name: "Mock data panel" }).getByRole("combobox", { name: "Data" }), "Normal");

    await expect(main(page).getByRole("link", { name: "Scriptor" })).toBeVisible();
    await expect(main(page).getByRole("heading", { name: "Could not load projects" })).toHaveCount(0);
  });
});
