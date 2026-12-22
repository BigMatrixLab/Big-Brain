import { chooseOption, expect, main, people, setMock, test } from "../fixtures";

const NADIA = `/people/view/?id=${people.nadia}`;

test.describe("Person hub", () => {
  test("a Superadmin opens Nadia's profile and sees the Work, Meetings, Leave and Money tabs with data", async ({ page }) => {
    await page.goto(NADIA);
    await expect(page.getByRole("heading", { level: 1, name: "Nadia Karim" })).toBeVisible();
    const tabs = page.getByRole("tablist", { name: "Person sections" });
    for (const name of ["Overview", "Work", "Meetings", "Log Book", "Leave", "Money", "Documents", "Account"]) {
      await expect(tabs.getByRole("tab", { name })).toBeVisible();
    }

    await tabs.getByRole("tab", { name: "Work" }).click();
    await expect(page).toHaveURL(/tab=work/);
    await expect(main(page).getByRole("region", { name: "Projects" }).or(main(page).getByRole("list", { name: "Projects" }))).toBeVisible();
    await expect(main(page).getByRole("link", { name: /Monsoon/ }).first()).toBeVisible();

    await tabs.getByRole("tab", { name: "Meetings" }).click();
    await expect(main(page).getByRole("heading", { name: "Upcoming" })).toBeVisible();

    await tabs.getByRole("tab", { name: "Leave" }).click();
    await expect(main(page).getByRole("list", { name: "Leave balances" })).toBeVisible();

    await tabs.getByRole("tab", { name: "Money" }).click();
    await expect(main(page).getByRole("heading", { name: "Member account" })).toBeVisible();
    await expect(main(page).getByRole("list", { name: "Expense requests" }).or(main(page).getByText("No expense requests"))).toBeVisible();

    await tabs.getByRole("tab", { name: "Account" }).click();
    await expect(main(page).getByRole("heading", { name: "Account actions" })).toBeVisible();
  });

  test("a project Lead opens a team member's profile and sees no Account or Money tab", async ({ page }) => {
    await setMock(page, { viewerId: people.ayesha });
    await page.goto(NADIA);
    await expect(page.getByRole("heading", { level: 1, name: "Nadia Karim" })).toBeVisible();
    const tabs = page.getByRole("tablist", { name: "Person sections" });
    await expect(tabs.getByRole("tab", { name: "Work" })).toBeVisible();
    await expect(tabs.getByRole("tab", { name: "Account" })).toHaveCount(0);
    await expect(tabs.getByRole("tab", { name: "Money" })).toHaveCount(0);
  });

  test("a plain Member gets not found on a colleague's profile and sees names as plain text", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto(NADIA);
    await expect(page.getByText("We could not find that person")).toBeVisible();

    await page.goto("/projects/");
    await main(page).getByRole("link", { name: /Scriptor/ }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Scriptor" })).toBeVisible();
    await expect(main(page).getByRole("link", { name: "Farhan Mahmud" })).toHaveCount(0);
  });

  test("a Superadmin edits a profile", async ({ page }) => {
    await page.goto(NADIA);
    await page.getByRole("button", { name: "Edit profile" }).click();
    const dialog = page.getByRole("dialog", { name: /Edit Nadia's profile/ });
    await dialog.getByLabel("Title").fill("Senior research assistant");
    await dialog.getByRole("button", { name: "Save profile" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Nadia's profile saved")).toBeVisible();
    await expect(main(page).getByText("Senior research assistant").first()).toBeVisible();
  });

  test("a Superadmin changes someone's sign-in email, and cannot take one already in use", async ({ page }) => {
    await page.goto(NADIA);
    await page.getByRole("button", { name: "Edit profile" }).click();
    const dialog = page.getByRole("dialog", { name: /Edit Nadia's profile/ });
    const email = dialog.getByRole("textbox", { name: "Email" });
    await email.fill("farhan@big-matrix.com");
    await dialog.getByRole("button", { name: "Save profile" }).click();
    await expect(dialog.getByText("Another account already uses that email address.")).toBeVisible();
    await email.fill("Nadia.Karim@Big-Matrix.com");
    await dialog.getByRole("button", { name: "Save profile" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Nadia now signs in with nadia.karim@big-matrix.com.")).toBeVisible();
  });

  test("offboarding reassigns one card, skips the rest, schedules a day, then cancels it", async ({ page }) => {
    await page.goto(`${NADIA}&tab=account`);
    await page.getByRole("button", { name: "Offboard", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Offboard Nadia Karim" });
    await expect(sheet.getByRole("heading", { name: /Open cards/ })).toBeVisible();

    // Reassign the first card; everything else keeps "Leave as is".
    await chooseOption(page, sheet.getByRole("combobox").first(), { index: 2 });

    await chooseOption(page, sheet.getByRole("combobox", { name: "Deactivate" }), /last working day/);
    await sheet.getByRole("button", { name: "Tomorrow" }).click();
    await sheet.getByRole("button", { name: "Offboard Nadia" }).click();

    await expect(sheet.getByText(/will be deactivated on/)).toBeVisible();
    await expect(sheet.getByRole("heading", { name: "Skipped" })).toBeVisible();
    await sheet.getByRole("button", { name: "Close", exact: true }).first().click();

    await expect(page.getByText(/^Deactivates on/)).toBeVisible();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByText("Nadia stays active")).toBeVisible();
    await expect(page.getByText(/^Deactivates on/)).toHaveCount(0);
  });

  test("names in a project team link to profiles for Superadmins", async ({ page }) => {
    await page.goto("/projects/");
    await main(page).getByRole("link", { name: /Monsoon/ }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: /Monsoon/ })).toBeVisible();
    const link = main(page).getByRole("link", { name: "Nadia Karim" }).first();
    await expect(link).toHaveAttribute("href", /\/people\/view\/\?id=usr_nadia/);
    await link.hover();
    await expect(page.getByRole("group", { name: "Nadia Karim, summary" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Nadia Karim, summary" }).getByRole("button", { name: "Message" })).toBeVisible();
  });

  test("the profile fits a phone @phone", async ({ page }) => {
    await page.goto(NADIA);
    await expect(page.getByRole("heading", { level: 1, name: "Nadia Karim" })).toBeVisible();
    await page.getByRole("tab", { name: "Work" }).click();
    await expect(main(page).getByRole("link", { name: /Monsoon/ }).first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
