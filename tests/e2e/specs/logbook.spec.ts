import { expect, main, setMock, test } from "../fixtures";

/** Imran Hossain: Member, nothing written this week, weeks 45 and 46 missing. */
const IMRAN = "usr_imran";

test.describe("Log Book", () => {
  test("a Member writes this week's lines with the keyboard and submits @phone", async ({ page }) => {
    await setMock(page, { viewerId: IMRAN });
    await page.goto("/logbook/");
    await expect(page.getByRole("heading", { level: 1, name: "Log Book" })).toBeVisible();

    const entry = main(page).getByRole("region", { name: /^Log Book, Week 47/ });
    await expect(entry).toContainText("Draft");
    const lines = entry.getByRole("list", { name: "Lines" });

    // An empty week offers "Add a line"; Enter starts a new bullet, Backspace on an empty bullet removes it.
    await expect(entry.getByRole("heading", { name: "Write this week's log" })).toBeVisible();
    await entry.getByRole("button", { name: "Add a line" }).press("Enter");
    await expect(lines.getByRole("textbox").first()).toBeFocused();
    const bullets = ["Reviewed the login rate limit PR", "Fixed the cursor jump after undo", "Wrote onboarding email copy"];
    for (const [i, text] of bullets.entries()) {
      await page.keyboard.type(text);
      await page.keyboard.press("Enter");
      // Wait for the new bullet to take focus before typing on.
      await expect(lines.getByRole("textbox").nth(i + 1)).toBeFocused();
    }
    await expect(lines.getByRole("textbox")).toHaveCount(4);
    await page.keyboard.press("Backspace");
    await expect(lines.getByRole("textbox")).toHaveCount(3);

    await expect(lines.getByRole("textbox", { name: "Line 1 of 3" })).toHaveValue("Reviewed the login rate limit PR");
    await expect(lines.getByRole("textbox", { name: "Line 2 of 3" })).toHaveValue("Fixed the cursor jump after undo");
    await expect(lines.getByRole("textbox", { name: "Line 3 of 3" })).toHaveValue("Wrote onboarding email copy");

    await entry.getByRole("button", { name: "Submit log" }).click();
    await expect(page.getByText("Week 47 submitted", { exact: true })).toBeVisible();
    await expect(entry).toContainText("Submitted");

    // The list of weeks shows it too.
    const weeks = main(page).getByRole("region", { name: "Your weeks" });
    await expect(weeks.getByRole("link", { name: /^Week 47 .*3 lines.*Submitted/ })).toBeVisible();
  });

  test("a missing past week is marked Late when filled in", async ({ page }) => {
    await setMock(page, { viewerId: IMRAN });
    await page.goto("/logbook/?week=2026-11-08");

    const entry = main(page).getByRole("region", { name: /^Log Book, Week 46/ });
    await expect(entry).toContainText("Missing");
    await expect(entry).toContainText("it will be marked Late");
    await entry.getByRole("button", { name: "Add a line" }).click();
    await expect(entry.getByRole("textbox").first()).toBeFocused();
    await page.keyboard.type("Set up the staging database");
    await entry.getByRole("button", { name: /Submit/ }).click();

    await expect(page.getByText("Week 46 submitted late", { exact: true })).toBeVisible();
    await expect(entry).toContainText("Late");
  });

  test("the CEO is exempt and has no Log Book of their own", async ({ page }) => {
    await setMock(page, { viewerId: "usr_monir" });
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main" });
    // The Log Book item leads the CEO to the team grid, not a personal log.
    await expect(nav.getByRole("link", { name: "Log Book" })).toHaveAttribute("href", "/logbook/team/");
    await nav.getByRole("link", { name: "Log Book" }).click();
    await expect(page).toHaveURL(/\/logbook\/team\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(main(page).getByText("Dr Monir Uddin")).toHaveCount(0);
  });
});
