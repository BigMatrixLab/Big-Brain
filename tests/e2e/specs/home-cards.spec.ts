import { expect, main, people, setMock, softNavigate, test } from "../fixtures";

test.describe("Home follows the boards", () => {
  test("a card added on the Scriptor board, assigned to me and due tomorrow, shows in My cards", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/projects/board/?id=prj_scriptor");
    const lanes = main(page).getByRole("region", { name: "Scriptor lanes" });
    const firstLane = lanes.getByRole("region").first();
    const laneName = (await firstLane.getAttribute("aria-label")) ?? "";

    // Add the card to the first lane.
    await firstLane.getByRole("button", { name: "Add card", exact: true }).click();
    await firstLane.getByRole("textbox", { name: `Title of the new card in ${laneName}` }).fill("Draft the 1.5 release notes");
    await page.keyboard.press("Enter");
    const card = firstLane.getByRole("article", { name: /^Draft the 1\.5 release notes/ });
    await expect(card).toBeVisible();
    await page.keyboard.press("Escape");

    // Open it, assign myself and set the due date to tomorrow.
    await card.click();
    // Scriptor's seed cards go up to SCR-45, so this one is SCR-46.
    const sheet = page.getByRole("dialog", { name: "Card SCR-46" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Assign people" }).click();
    await page.getByRole("menuitemcheckbox", { name: /Misbah Khan/ }).click();
    await page.keyboard.press("Escape");
    await expect(sheet.getByRole("group", { name: "Assignees" })).toContainText("Misbah Khan");
    await sheet.getByRole("button", { name: "Tomorrow" }).click();
    // The date saves a moment later; the board card then names its due state.
    await expect(card).toHaveAccessibleName(/^Draft the 1\.5 release notes, /);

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
