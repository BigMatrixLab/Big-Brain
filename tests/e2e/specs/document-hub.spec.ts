import { expect, main, people, setMock, test } from "../fixtures";

test.describe("Document Hub", () => {
  test("files organisation documents by category and keeps confidential ones from Admins", async ({ page }) => {
    await setMock(page, { viewerId: people.farhan });
    await page.goto("/documents/");
    await expect(page.getByRole("heading", { level: 1, name: "Documents" })).toBeVisible();
    const rail = main(page).getByRole("navigation", { name: "Document Hub" });
    await rail.getByRole("button", { name: /^Funding/ }).click();
    await expect(page).toHaveURL(/cat=cat_funding/);
    const table = main(page).getByRole("table", { name: "Documents" });
    await expect(table.getByRole("row")).toHaveCount(4);
    await expect(table).toContainText("ICT Division grant award letter");
    // Admins never see confidential files, nor the Confidential view.
    await expect(rail.getByRole("button", { name: /^Confidential/ })).toHaveCount(0);
    await rail.getByRole("button", { name: /^Contracts & NDAs/ }).click();
    await expect(table).not.toContainText("Executive compensation agreement");

    // Opening a file shows its details in a side sheet.
    await table.getByRole("row", { name: /NDA, Acme Logistics/ }).click();
    const sheet = page.getByRole("dialog", { name: /NDA, Acme Logistics/ });
    await expect(sheet.getByText("Acme Logistics Ltd").first()).toBeVisible();
    await expect(sheet.getByLabel("Title")).toHaveValue("NDA, Acme Logistics");
  });

  test("a Superadmin renames someone's file and the owner is told", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    // Old Hub links still work.
    await page.goto("/documents/hub/?open=upload:upl_01");
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Title").fill("CV 2026");
    await sheet.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Misbah Khan sees a notice about the change.")).toBeVisible();
  });
});
