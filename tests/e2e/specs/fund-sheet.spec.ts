import { chooseOption, expect, main, people, setMock, test } from "../fixtures";

test.describe("Fund sheet like the finance sheet", () => {
  test("a Superadmin adds a grant, then an expense that shows in the register with its ID", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/finance/");
    await expect(main(page).getByRole("table", { name: "Master funding portfolio" })).toBeVisible();

    // New grant: the sheet's header fields.
    await main(page).getByRole("button", { name: "New grant" }).click();
    const form = page.getByRole("dialog", { name: "New grant" });
    await form.getByRole("button", { name: "Add grant" }).click();
    await expect(form.getByLabel("Project title")).toHaveAttribute("aria-invalid", "true");
    await form.getByLabel("Project title").fill("HealthTech remote patient monitoring");
    await form.getByLabel("Fund code").fill("HT");
    await chooseOption(page, form.getByRole("combobox", { name: "Principal investigator (PI)" }), /^Dr Monir Uddin/);
    await form.getByRole("button", { name: "Add an RA" }).click();
    await chooseOption(page, form.getByRole("combobox", { name: "Assigned RA 1" }), /^Nadia Karim/);
    await form.getByLabel("Total award amount").fill("225000");
    await form.getByLabel("Funder or source").fill("National Institutes of Health");
    await form.getByLabel("Grant award ID").fill("NIH-R01-HT-2026");
    await form.getByRole("button", { name: "Add grant" }).click();
    await expect(form).toBeHidden();

    // The fund page: details, categories and the register.
    await expect(page.getByRole("heading", { level: 1, name: "HealthTech remote patient monitoring" })).toBeVisible();
    const details = main(page).getByRole("region", { name: "Fund details" });
    await expect(details).toContainText("Dr Monir Uddin");
    await expect(details).toContainText("Nadia Karim");
    await expect(details).toContainText("NIH-R01-HT-2026");
    await expect(details).toContainText("৳2,25,000.00");
    const categories = main(page).getByRole("table", { name: /^Spending by category/ });
    for (const name of ["Data collection", "Transportation", "Equipment", "Salary", "Others"]) await expect(categories).toContainText(name);

    // Add expense.
    await main(page).getByRole("button", { name: "Add expense" }).first().click();
    const add = page.getByRole("dialog", { name: "Add expense" });
    await add.getByLabel("Amount").fill("12000");
    await chooseOption(page, add.getByRole("combobox", { name: "Category" }), "Data collection");
    await add.getByLabel("Description").fill("Household survey, Sunamganj");
    await add.getByLabel("Vendor / payee").fill("Survey team");
    await add.getByLabel("Receipt ref").fill("RCP-2001");
    await add.getByRole("button", { name: "Add expense" }).click();
    await expect(add).toBeHidden();

    const register = main(page).getByRole("table", { name: /^Expense register/ });
    const row = register.getByRole("row").filter({ hasText: "Household survey, Sunamganj" });
    await expect(row).toContainText("EXP-HT-001");
    await expect(row).toContainText("Data collection");
    await expect(row).toContainText("Survey team");
    await expect(row).toContainText("৳12,000.00");
    await expect(row).toContainText("RCP-2001");
    // Paid is the default for an expense, so the register shows a status only when an entry is voided.
    await expect(row).not.toContainText("Voided");
    await expect(main(page).getByRole("group", { name: "Totals for the rows shown" })).toContainText("৳12,000.00");
  });
});
