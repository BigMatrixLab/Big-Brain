import type { Page } from "@playwright/test";
import { expect, main, people, setMock, test } from "../fixtures";

// Phase 4 of docs/01-product/connected-plan.md: the command menu (Ctrl+K, or "/") also searches the server, and
// groups what it finds by kind. The mock API applies the server's visibility rules.
//   Scriptor card SCR-45 is visible to Misbah (a Scriptor member); funds and funding calls only to Superadmins.

async function openMenu(page: Page) {
  await expect(main(page)).toBeVisible();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Search" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe("Search", () => {
  test("typing a card reference and pressing Enter opens the card", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/");
    await expect(main(page)).toBeVisible();
    const dialog = await openMenu(page);
    const input = dialog.getByRole("combobox");
    await input.fill("scr-45");

    // Server results arrive under a heading for their kind.
    const card = dialog.getByRole("option", { name: /^SCR-45 / });
    await expect(card).toBeVisible();
    await expect(dialog.getByRole("group", { name: "Cards" })).toBeVisible();
    await expect(card).toHaveAttribute("aria-selected", "true");
    await expect(input).toHaveAttribute("aria-activedescendant", (await card.getAttribute("id")) ?? "");

    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/projects\/board\/\?id=prj_scriptor&card=SCR-45/);
    await expect(page.getByRole("dialog", { name: "Card SCR-45" })).toBeVisible();
  });

  test("a Member does not see funds or funding calls", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/");
    const dialog = await openMenu(page);
    await dialog.getByRole("combobox").fill("Lab research grant");
    await expect(dialog.getByText("No results for")).toBeVisible();
    await expect(dialog.getByRole("group", { name: "Funds" })).toHaveCount(0);
    await expect(dialog.getByRole("group", { name: "Funding calls" })).toHaveCount(0);
    await dialog.getByRole("combobox").fill("round 9");
    await expect(dialog.getByText("No results for")).toBeVisible();
    await expect(dialog.getByRole("group", { name: "Funding calls" })).toHaveCount(0);
  });

  test("a Superadmin sees funds and funding calls", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/");
    const dialog = await openMenu(page);
    await dialog.getByRole("combobox").fill("Lab research grant");
    await expect(dialog.getByRole("group", { name: "Funds" }).getByRole("option", { name: /Lab research grant 2026/ })).toBeVisible();
    await expect(dialog.getByRole("group", { name: "Funding calls" })).toBeVisible();
  });

  test("arrow keys move through server rows like any other, and Enter opens the page", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/");
    const dialog = await openMenu(page);
    const input = dialog.getByRole("combobox");
    await input.fill("innovation");
    const calls = dialog.getByRole("group", { name: "Funding calls" }).getByRole("option");
    await expect(calls.nth(1)).toBeVisible();
    await expect(calls.nth(0)).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowDown");
    await expect(calls.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(calls.nth(0)).toHaveAttribute("aria-selected", "false");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    // Wraps from the first row to the last row of the group (these are the last rows in the list).
    await expect(calls.last()).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/fund-tracker\/\?card=opp_/);
  });

  test("clicking a server row opens its page", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/");
    const dialog = await openMenu(page);
    await dialog.getByRole("combobox").fill("Lab research grant");
    await dialog.getByRole("group", { name: "Funds" }).getByRole("option", { name: /Lab research grant 2026/ }).click();
    await expect(page).toHaveURL(/\/finance\/fund\/\?id=/);
  });

  test("a person already in the instant results is not listed twice", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/");
    const dialog = await openMenu(page);
    await dialog.getByRole("combobox").fill("Farhan");
    await expect(dialog.getByRole("option", { name: /Farhan Mahmud/ }).first()).toBeVisible();
    // The loading rows go away once the server has answered.
    await expect(dialog.getByRole("status", { name: "Searching" })).toHaveCount(0);
    await expect(dialog.getByRole("option", { name: /Farhan Mahmud/ })).toHaveCount(1);
  });

  test("shows a loading row while the server answers", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah, delayMs: 400 });
    await page.goto("/");
    const dialog = await openMenu(page);
    await dialog.getByRole("combobox").fill("scriptor");
    await expect(dialog.getByRole("status", { name: "Searching" })).toBeVisible();
    await expect(dialog.getByRole("option", { name: /^Scriptor/ }).first()).toBeVisible();
  });

  test("shows an error with Retry when the search fails, and pages still work", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah, scenario: "error" });
    await page.goto("/");
    const dialog = await openMenu(page);
    await dialog.getByRole("combobox").fill("scriptor");
    await expect(dialog.getByText("Could not search everything.")).toBeVisible();
    const retry = dialog.getByRole("button", { name: "Retry search" });
    await expect(retry).toBeVisible();
    await retry.click();
    await expect(dialog.getByText("Could not search everything.")).toBeVisible();
    // Pages and actions still work while the server is down.
    await dialog.getByRole("combobox").fill("projects");
    await expect(dialog.getByRole("option", { name: "Projects" }).first()).toBeVisible();
  });

  test("one letter does not ask the server", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/");
    const dialog = await openMenu(page);
    await dialog.getByRole("combobox").fill("s");
    await expect(dialog.getByRole("status", { name: "Searching" })).toHaveCount(0);
    await expect(dialog.getByRole("group", { name: "Cards" })).toHaveCount(0);
  });
});
