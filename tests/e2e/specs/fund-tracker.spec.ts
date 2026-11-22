import { chooseOption, expect, main, people, setMock, test } from "../fixtures";

test.describe("Fund tracker", () => {
  test("a Superadmin adds a call and approving it opens a fund in Finance", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/fund-tracker/");
    await expect(page.getByRole("heading", { level: 1, name: "Fund tracker" })).toBeVisible();
    for (const lane of ["Found", "Applying", "Applied", "Approved", "Rejected"]) await expect(main(page).getByRole("region", { name: new RegExp(`^${lane}`) })).toBeVisible();

    await main(page).getByRole("button", { name: "Add call" }).first().click();
    const form = page.getByRole("dialog", { name: "Add a funding call" });
    await form.getByRole("button", { name: "Add call" }).click();
    await expect(form.getByLabel("Title")).toHaveAttribute("aria-invalid", "true");
    await form.getByLabel("Title").fill("Open data challenge");
    await form.getByLabel("Funder").fill("Open data trust");
    await chooseOption(page, form.getByRole("combobox", { name: "Type" }), "Award or prize");
    await form.getByLabel("Expected amount").fill("300000");
    await form.getByRole("button", { name: "Add call" }).click();
    await expect(form).toBeHidden();
    const found = main(page).getByRole("region", { name: /^Found/ });
    const card = found.getByRole("article", { name: /Open data challenge/ });
    await expect(card).toContainText("Open data trust");
    await expect(card).toContainText("৳3,00,000.00");

    // Move it to Approved with the Move to menu: the approve dialog opens.
    await card.hover();
    await card.getByRole("button", { name: "Move Open data challenge" }).click();
    await page.getByRole("menuitemradio", { name: "Approved" }).click();
    const approve = page.getByRole("dialog", { name: "Approve and open a fund?" });
    await expect(approve).toBeVisible();
    await approve.getByLabel("Fund code").fill("ODC");
    await approve.getByRole("button", { name: "Approve and open fund" }).click();
    await expect(approve).toBeHidden();
    const approved = main(page).getByRole("region", { name: /^Approved/ }).getByRole("article", { name: /Open data challenge/ });
    await expect(approved).toContainText("Open fund ODC");

    // The fund is in the Finance portfolio.
    await approved.getByRole("link", { name: /Open fund/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Open data challenge" })).toBeVisible();
    await expect(main(page).getByRole("region", { name: "Fund details" })).toContainText("৳3,00,000.00 still to receive");
  });

  test("Members and Admins cannot open it", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/fund-tracker/");
    await expect(page.getByText("The Fund tracker is limited to Superadmins.")).toBeVisible();
  });
});
