import { credentials, expect, setSignedOut, test } from "../fixtures";

test.describe("Invite and first sign-in", () => {
  test.beforeEach(async ({ page }) => {
    await setSignedOut(page);
  });

  test("Ruma sets a password and profile, skips 2FA and lands on Home @phone", async ({ page }) => {
    await page.goto(`/invite/?token=${credentials.inviteToken}`);

    await expect(page.getByRole("heading", { level: 1, name: "Welcome to Big-Matrix Ops, Ruma" })).toBeVisible();
    const progress = page.getByRole("list", { name: "Account setup progress" });
    await expect(progress.getByRole("listitem").first()).toContainText("current step");
    await expect(page.getByLabel("Work email")).toHaveValue("ruma@big-matrix.com");

    // Step 1: a short password is refused with a hint on how to fix it.
    await page.getByLabel("Choose a password").fill("short");
    await page.getByLabel("Confirm new password").fill("short");
    await page.getByRole("button", { name: "Continue to your profile" }).click();
    await expect(page.getByLabel("Choose a password")).toHaveAttribute("aria-invalid", "true");

    await page.getByLabel("Choose a password").fill("lantern-orbit-cascade-17");
    await page.getByLabel("Confirm new password").fill("lantern-orbit-cascade-17");
    await page.getByRole("button", { name: "Continue to your profile" }).click();

    // Step 2: profile.
    await expect(progress.getByRole("listitem").nth(1)).toContainText("current step");
    const displayName = page.getByLabel("Display name");
    await expect(displayName).toBeVisible();
    await displayName.fill("Ruma Begum");
    await page.getByLabel(/^Job title/).fill("Research Assistant");
    await page.getByRole("button", { name: "Create my account" }).click();

    // Step 3: two-step sign-in is optional for a Member.
    await expect(progress.getByRole("listitem").nth(2)).toContainText("current step");
    await expect(page.getByRole("img", { name: "QR code to add Big-Matrix Ops to your authenticator app" })).toBeVisible();
    await page.getByRole("button", { name: "Set up later" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: /Ruma/ })).toBeVisible();
  });

  test("an expired invite explains itself and points to sign in", async ({ page }) => {
    await page.goto("/invite/?token=expired-invite");
    await expect(page.getByRole("heading", { level: 1, name: "This invite has expired" })).toBeVisible();
    await expect(page.getByRole("link", { name: /sign in/i })).toBeVisible();
  });
});
