import { expect, main, people, setMock, softNavigate, test } from "../fixtures";

test.describe("Home follows the boards", () => {
  test("a card added on the Scriptor board, assigned to me and due tomorrow, shows in My cards", async ({ page }) => {
    // The fixtures are dated from Wed 18 Nov 2026, so "Tomorrow" must be the fixture tomorrow, not the real one.
    await page.clock.setFixedTime("2026-11-18T05:00:00Z");
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/projects/board/?id=prj_scriptor");
    const lanes = main(page).getByRole("region", { name: "Scriptor lanes" });
    const firstLane = lanes.getByRole("region").first();
    const laneName = (await firstLane.getAttribute("aria-label")) ?? "";

    // Add the card to the first lane with the card form: assigned to me and due tomorrow.
    await firstLane.getByRole("button", { name: "Add card", exact: true }).click();
    const form = page.getByRole("dialog", { name: "Add a card" });
    await form.getByRole("textbox", { name: "Title" }).fill("Draft the 1.5 release notes");
    await form.getByRole("button", { name: "Assign people" }).click();
    await page.getByRole("menuitemcheckbox", { name: /Misbah Khan/ }).click();
    await page.keyboard.press("Escape");
    await expect(form.getByRole("group", { name: /Assignees/ })).toContainText("Misbah Khan");
    await form.getByRole("button", { name: "Tomorrow" }).click();
    await form.getByRole("button", { name: "Add card", exact: true }).click();
    await expect(form).toBeHidden();
    // The board card names its due state.
    const card = firstLane.getByRole("article", { name: /^Draft the 1\.5 release notes, / });
    await expect(card).toBeVisible();

    // The sheet shows the details read only, with Edit card. Scriptor's seed cards go up to SCR-45, so this one is SCR-46.
    await card.click();
    const sheet = page.getByRole("dialog", { name: "Card SCR-46" });
    await expect(sheet).toContainText("Misbah Khan");
    await expect(sheet.getByRole("button", { name: "Edit card" })).toBeVisible();
    await sheet.getByRole("button", { name: "Close" }).first().click();

    // Client-side navigation keeps the mock's boards, so Home sees the new card.
    await softNavigate(page, "/");
    const myCards = main(page).getByRole("list", { name: "Cards due soon" });
    const row = myCards.getByRole("link", { name: /Draft the 1\.5 release notes/ });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Scriptor");
    await expect(row).toContainText(laneName);
    await expect(row).toContainText("SCR-46");
  });
});
