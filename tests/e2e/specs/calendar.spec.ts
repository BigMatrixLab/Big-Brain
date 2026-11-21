import { expect, main, people, setMock, test } from "../fixtures";

test.describe("Settings > Calendar", () => {
  test("gets, copies and resets the calendar link @phone", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/settings/?tab=calendar");
    const m = main(page);
    await expect(m.getByRole("heading", { name: "Calendar link" })).toBeVisible();

    await m.getByRole("button", { name: "Get calendar link" }).click();
    const field = m.getByLabel("Your calendar link");
    const first = await field.inputValue();
    expect(first).toMatch(/\/api\/v1\/calendar\/[A-Za-z0-9_-]{43}\.ics$/);
    await expect(m.getByRole("link", { name: "Add to Google Calendar" })).toHaveAttribute("href", /^https:\/\/calendar\.google\.com\/calendar\/r\?cid=webcal%3A%2F%2F/);

    await m.getByRole("button", { name: "Copy link" }).click();
    await expect(m.getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(first);

    await m.getByRole("button", { name: "Reset link" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Reset your calendar link?" });
    await dialog.getByRole("button", { name: "Reset link" }).click();
    await expect(dialog).toBeHidden();
    await expect(field).not.toHaveValue(first);
    expect(await field.inputValue()).toMatch(/\.ics$/);
  });

  test("saves item switches and shows Google sync as not set up", async ({ page }) => {
    await setMock(page, { viewerId: people.farhan });
    await page.goto("/settings/?tab=calendar");
    const m = main(page);
    const led = m.getByRole("switch", { name: "Deadlines in projects I lead" });
    await expect(led).not.toBeChecked();
    await led.click();
    await expect(led).toBeChecked();
    await expect(m.getByRole("switch", { name: "My meetings" })).toBeChecked();
    await expect(m.getByRole("button", { name: "Connect Google Calendar" })).toBeDisabled();
    await expect(m.getByText("An admin must set up Google sign-in")).toBeVisible();
  });

  test("the Meetings page links to Settings > Calendar", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/meetings/");
    await main(page).getByRole("link", { name: "Sync to Google Calendar" }).click();
    await expect(page).toHaveURL(/\/settings\/\?tab=calendar$/);
    await expect(main(page).getByRole("heading", { name: "Calendar link" })).toBeVisible();
  });
});
