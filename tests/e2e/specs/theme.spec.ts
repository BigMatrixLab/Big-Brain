import { expect, main, people, setMock, setSignedOut, setTheme, test } from "../fixtures";

test.describe("Themes", () => {
  test("Settings > Appearance switches to FUI and back, and the choice survives a reload @phone", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/settings/");
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-theme", "standard");

    await main(page).getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name: "Appearance" }).click();
    const appearance = main(page).getByRole("region", { name: "Appearance" });
    const theme = appearance.getByRole("radiogroup", { name: "Theme" });
    await expect(theme.getByRole("radio", { name: "Standard" })).toBeChecked();

    // Mode buttons apply at once.
    const mode = appearance.getByRole("group", { name: "Light or dark" });
    await mode.getByRole("button", { name: "Dark" }).click();
    await expect(html).toHaveAttribute("data-mode", "dark");
    await expect(mode.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");

    await theme.getByRole("radio", { name: "FUI" }).check();
    await expect(html).toHaveAttribute("data-theme", "fui");
    // Only the active theme's stylesheet applies.
    await expect
      .poll(() =>
        page.evaluate(() =>
          Array.from(document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]"))
            .filter((link) => link.href.includes("/themes/"))
            .filter((link) => !link.disabled)
            .map((link) => new URL(link.href).pathname.split("/")[2]),
        ),
      )
      .toEqual(["fui", "fui"]);

    // The bootstrap script applies the saved theme before first paint on the next load.
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "fui");

    // The reload keeps ?tab=appearance, so the section is open again.
    await expect(page).toHaveURL(/tab=appearance/);
    await main(page).getByRole("radiogroup", { name: "Theme" }).getByRole("radio", { name: "Standard" }).check();
    await expect(html).toHaveAttribute("data-theme", "standard");
  });

  test("a saved FUI theme is applied on the first load", async ({ page }) => {
    // Signed out: a signed-in person is sent on to Home from the sign-in page.
    await setSignedOut(page);
    await setTheme(page, "fui", "dark");
    await page.goto("/sign-in/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "fui");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in to Big-Matrix Ops" })).toBeVisible();
  });

  test("Standard dark from storage sets data-mode", async ({ page }) => {
    await setTheme(page, "standard", "dark");
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "standard");
    await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  });
});
