import { chooseOption, expect, main, people, setMock, test } from "../fixtures";

test.describe("Projects", () => {
  test("an Admin creates a project, adds a card and moves it with the keyboard", async ({ page }) => {
    await setMock(page, { viewerId: people.farhan });
    await page.goto("/projects/");
    await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();

    await page.getByRole("button", { name: "New project" }).click();
    const dialog = page.getByRole("dialog", { name: "New project" });
    await expect(dialog).toBeVisible();

    // Leaving the lead out is refused with a hint.
    await dialog.getByLabel("Name").fill("Harbour Survey");
    await dialog.getByRole("button", { name: "Create project" }).click();
    await expect(dialog.getByText("Choose who leads the project.")).toBeVisible();

    await dialog.getByLabel("Description").fill("Mapping the river port with drones.");
    await chooseOption(page, dialog.getByRole("combobox", { name: "Lead" }), "Farhan Mahmud, Software Developer");
    await dialog.getByRole("button", { name: "Add members" }).click();
    await page.getByRole("menuitemcheckbox", { name: /Misbah Khan/ }).click();
    await page.keyboard.press("Escape");
    await expect(dialog.getByRole("group", { name: /Members/ })).toContainText("Misbah Khan");
    await dialog.getByRole("button", { name: "Create project" }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByRole("heading", { level: 1, name: "Harbour Survey" })).toBeVisible();
    await expect(page.getByText("Project created")).toBeVisible();

    // Open the board and add a card to the first lane.
    await main(page).getByRole("link", { name: "Open board" }).first().click();
    const lanes = main(page).getByRole("region", { name: "Harbour Survey lanes" });
    const firstLane = lanes.getByRole("region").first();
    const secondLane = lanes.getByRole("region").nth(1);
    const firstName = (await firstLane.getAttribute("aria-label")) ?? "";
    const secondName = (await secondLane.getAttribute("aria-label")) ?? "";

    await firstLane.getByRole("button", { name: "Add card", exact: true }).click();
    await firstLane.getByRole("textbox", { name: `Title of the new card in ${firstName}` }).fill("Fly the north bank");
    await page.keyboard.press("Enter");
    const card = firstLane.getByRole("article", { name: "Fly the north bank" });
    await expect(card).toBeVisible();
    // Escape closes the add form.
    await page.keyboard.press("Escape");
    await expect(firstLane.getByRole("textbox", { name: `Title of the new card in ${firstName}` })).toBeHidden();
    // Focus goes back to the lane's Add card button.
    await expect(firstLane.getByRole("button", { name: "Add card", exact: true })).toBeFocused();

    // Space picks it up, the right arrow moves it a lane over, Space drops it.
    await card.focus();
    await page.keyboard.press("Space");
    await expect(card).toHaveAttribute("aria-grabbed", "true");
    await expect(page.getByText(/Picked up Fly the north bank/)).toBeAttached();
    await page.keyboard.press("ArrowRight");

    const moved = secondLane.getByRole("article", { name: "Fly the north bank" });
    await expect(moved).toBeFocused();
    await expect(moved).toHaveAttribute("aria-grabbed", "true");
    await page.keyboard.press("Space");
    await expect(moved).toHaveAttribute("aria-grabbed", "false");

    await expect(firstLane.getByRole("article", { name: "Fly the north bank" })).toHaveCount(0);
    await expect(page.getByText(`Dropped Fly the north bank in ${secondName}`)).toBeAttached();
    await expect(secondLane.getByRole("heading", { name: new RegExp(`^${secondName} 1 card`) })).toBeVisible();
  });

  test("a Member sees only their projects and cannot create one", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/projects/");
    await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
    await expect(page.getByText("Projects you belong to.")).toBeVisible();
    await expect(page.getByRole("button", { name: "New project" })).toHaveCount(0);
    await expect(main(page).getByRole("link", { name: "Scriptor" })).toBeVisible();
    await expect(main(page).getByRole("link", { name: "Monsoon Sensors" })).toHaveCount(0);
  });
});
