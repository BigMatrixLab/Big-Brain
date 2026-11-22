import { credentials, expect, setSignedOut, signIn, test, typeCode } from "../fixtures";

test.describe("Sign in with 2FA", () => {
  test.beforeEach(async ({ page }) => {
    await setSignedOut(page);
  });

  test("wrong password, then the right one and the code, then the sign-in prompts @phone", async ({ page }) => {
    await page.goto("/sign-in/");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in to Big-Matrix Ops" })).toBeVisible();

    // Rafiul Islam: Admin with 2FA and one missing Log Book week.
    await page.getByLabel("Work email").fill("rafi@big-matrix.com");
    await page.getByLabel("Password", { exact: true }).fill("not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();

    const problem = page.getByRole("alert").filter({ hasText: "Email or password is wrong" });
    await expect(problem).toBeVisible();
    await expect(problem).toContainText("4 tries left");
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("aria-invalid", "true");

    await page.getByLabel("Password", { exact: true }).fill(credentials.password);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL(/\/sign-in\/verify\/$/);
    await expect(page.getByRole("heading", { level: 1, name: "Check your authenticator" })).toBeVisible();
    await expect(page.getByText("rafi@big-matrix.com")).toBeVisible();
    await typeCode(page, credentials.code);

    // Fresh sign-in: the shell shows the missing Log Book week once.
    const prompt = page.getByRole("dialog", { name: "One Log Book week is missing" });
    await expect(prompt).toBeVisible();
    await expect(prompt.getByText("Missing", { exact: true })).toBeVisible();
    await prompt.getByRole("button", { name: "Remind me later" }).click();
    await expect(prompt).toBeHidden();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1, name: /Rafiul/ })).toBeVisible();
  });

  test("a wrong code is refused and the right one signs in", async ({ page }) => {
    await page.goto("/sign-in/");
    await page.getByLabel("Work email").fill("farhan@big-matrix.com");
    await page.getByLabel("Password", { exact: true }).fill(credentials.password);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Check your authenticator" })).toBeVisible();
    await typeCode(page, "000000");
    await expect(page.getByRole("alert").filter({ hasText: /code/i }).first()).toBeVisible();
    await expect(page).toHaveURL(/\/sign-in\/verify\/$/);

    await typeCode(page, credentials.code);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: /Farhan/ })).toBeVisible();
  });

  test("a Member without 2FA gets the 2FA reminder after a fresh sign-in", async ({ page }) => {
    // Nadia Karim: Member, no 2FA, one missing week.
    await signIn(page, "nadia@big-matrix.com");

    const reminder = page.getByRole("dialog", { name: "Turn on two-factor authentication" });
    await expect(reminder).toBeVisible();
    await reminder.getByRole("button", { name: "Not now" }).click();

    const missing = page.getByRole("dialog", { name: "One Log Book week is missing" });
    await expect(missing).toBeVisible();
    await missing.getByRole("button", { name: /Fill in week/ }).click();
    await expect(page).toHaveURL(/\/logbook\/\?week=/);
    await expect(page.getByRole("heading", { level: 1, name: "Log Book" })).toBeVisible();
  });
});
