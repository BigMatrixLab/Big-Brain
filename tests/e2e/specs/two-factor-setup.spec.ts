import { credentials, expect, people, setMock, test, typeCode } from "../fixtures";

test.describe("2FA setup", () => {
  test("a Member scans, enters the code and saves recovery codes", async ({ page }) => {
    await setMock(page, { viewerId: people.ayesha });
    await page.goto("/settings/security/2fa/");

    await expect(page.getByRole("heading", { level: 1, name: "Two-step sign-in" })).toBeVisible();
    const setup = page.getByRole("region", { name: "Set up two-step sign-in" });
    const progress = setup.getByRole("list", { name: "Two-step sign-in setup progress" });

    // Part 1: QR code and the key to type instead.
    await expect(setup.getByRole("img", { name: "QR code to add Big-Matrix Ops to your authenticator app" })).toBeVisible();
    await expect(setup.getByRole("button", { name: "Copy key" })).toBeVisible();
    await setup.getByRole("button", { name: "Continue to the code" }).click();

    // Part 2: a wrong code is refused, the right one turns 2FA on.
    await expect(progress.getByRole("listitem").nth(1)).toContainText("current step");
    const codeGroup = setup.getByRole("group", { name: "6-digit code from your authenticator app" });
    await typeCode(page, "000000", codeGroup);
    await expect(setup.getByRole("alert").first()).toBeVisible();
    await typeCode(page, credentials.code, codeGroup);

    // Part 3: recovery codes.
    await expect(setup.getByRole("heading", { name: /Two-step sign-in is on/ })).toBeVisible();
    const codes = setup.getByRole("list", { name: "Recovery codes" }).getByRole("listitem");
    await expect(codes).toHaveCount(10);
    await expect(setup.getByRole("button", { name: "Download codes" })).toBeVisible();
    await expect(setup.getByRole("button", { name: "Copy codes" })).toBeVisible();

    // Finishing needs the box ticked; the error says how to fix it.
    const finish = setup.getByRole("button", { name: /Finish|Done/ });
    await finish.click();
    await expect(setup.getByText("Tick the box once you have saved the codes")).toBeVisible();
    await setup.getByRole("checkbox", { name: "I have saved these codes" }).check();
    await expect(setup.getByText("Tick the box once you have saved the codes")).toBeHidden();
    await finish.click();

    await expect(page.getByRole("heading", { level: 2, name: "Two-step sign-in is on" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to Settings" })).toBeVisible();
  });
});
