import { chooseOption, expect, main, people, setMock, switchViewer, test } from "../fixtures";

const PURPOSE = "Bus fares to the Sylhet field site";

test.describe("Expense request", () => {
  test("a Member submits, a Superadmin approves and pays, in one page session", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/finance/requests/");
    await expect(page.getByRole("heading", { level: 1, name: "Expense requests" })).toBeVisible();

    // Misbah sends a request with a receipt.
    await main(page).getByRole("button", { name: "New request" }).first().click();
    const form = page.getByRole("dialog", { name: "New expense request" });
    await expect(form).toBeVisible();

    // Sending empty points at what is missing.
    await form.getByRole("button", { name: "Send request" }).click();
    await expect(form.getByLabel("Purpose")).toHaveAttribute("aria-invalid", "true");

    await form.getByLabel("Purpose").fill(PURPOSE);
    await form.getByLabel("Amount").fill("1250.50");
    await chooseOption(page, form.getByRole("combobox", { name: "Category" }), "Transportation");
    await chooseOption(page, form.getByRole("combobox", { name: "Project" }), "Scriptor");
    const chooser = page.waitForEvent("filechooser");
    await form.getByRole("button", { name: "Browse files" }).click();
    await (await chooser).setFiles({ name: "bus-tickets.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%mock\n") });
    await expect(form.getByText("bus-tickets.pdf added.")).toBeAttached();
    await expect(form.getByRole("button", { name: "Send request" })).toBeEnabled();
    await expect(form.getByLabel("Purpose")).not.toHaveAttribute("aria-invalid", "true");
    await form.getByRole("button", { name: "Send request" }).click();
    await expect(form).toBeHidden();

    const mine = main(page).getByRole("table", { name: "My expense requests" });
    const row = mine.getByRole("row").filter({ hasText: PURPOSE });
    await expect(row).toContainText("৳1,250.50");
    await expect(row).toContainText("Pending");
    const reference = (await row.getByRole("cell").first().innerText()).trim();
    expect(reference).toMatch(/^EXP-\d+$/);

    // Tanvir (Superadmin) approves it, without reloading the page.
    await switchViewer(page, /^Tanvir Hasan/);
    await main(page).getByRole("tab", { name: /^Approvals/ }).click();
    const approvals = main(page).getByRole("tabpanel", { name: /^Approvals/ });
    const pending = approvals.getByRole("row").filter({ hasText: reference });
    await expect(pending).toContainText("Misbah Khan");
    await pending.getByRole("cell", { name: reference, exact: true }).click();

    const sheet = page.getByRole("dialog", { name: `Expense request ${reference}` });
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText(PURPOSE);
    await sheet.getByRole("button", { name: "Approve" }).click();
    await expect(sheet.getByRole("list", { name: "Request progress" })).toContainText("Approved");

    // Then marks it paid from a fund.
    await sheet.getByRole("button", { name: /Mark paid/ }).click();
    const pay = page.getByRole("dialog", { name: `Mark ${reference} paid?` });
    await expect(pay).toBeVisible();
    await expect(pay.getByLabel("Fund")).toBeVisible();
    // The category (Transportation) suggests the Travel head.
    await expect(pay.getByLabel("Budget head")).toContainText("Travel");
    await pay.getByRole("button", { name: "Mark paid" }).click();
    await expect(pay).toBeHidden();
    await expect(sheet.getByRole("list", { name: "Request progress" })).toContainText("Paid");

    // Back as Misbah, the request shows Paid.
    // Focus comes back into the sheet after the payment (the next frame), so Escape still closes it.
    await expect.poll(() => sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await switchViewer(page, /^Misbah Khan/);
    await expect(mine.getByRole("row").filter({ hasText: PURPOSE })).toContainText("Paid");
  });

  test("a request for Other needs a note, and Pay now moves it into the member's account", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/finance/requests/");
    await main(page).getByRole("button", { name: "New request" }).first().click();
    const form = page.getByRole("dialog", { name: "New expense request" });
    await form.getByLabel("Purpose").fill("Router for the office");
    await form.getByLabel("Amount").fill("3200");
    await chooseOption(page, form.getByRole("combobox", { name: "Category" }), "Equipment");
    await form.getByRole("button", { name: "Other" }).click();
    const note = form.getByLabel("What is it for?");
    const chooser = page.waitForEvent("filechooser");
    await form.getByRole("button", { name: "Browse files" }).click();
    await (await chooser).setFiles({ name: "router.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%mock\n") });
    await expect(form.getByText("router.pdf added.")).toBeAttached();
    // An empty note is refused.
    await form.getByRole("button", { name: "Send request" }).click();
    await expect(note).toHaveAttribute("aria-invalid", "true");
    await note.fill("Office network");
    await expect(note).not.toHaveAttribute("aria-invalid", "true");
    await form.getByRole("button", { name: "Send request" }).click();
    await expect(form).toBeHidden();
    const row = main(page).getByRole("table", { name: "My expense requests" }).getByRole("row").filter({ hasText: "Router for the office" });
    await expect(row).toContainText("Other: Office network");
    const reference = (await row.getByRole("cell").first().innerText()).trim();

    // Tanvir pays it right away, straight from pending.
    await switchViewer(page, /^Tanvir Hasan/);
    await main(page).getByRole("tab", { name: /^Approvals/ }).click();
    await main(page).getByRole("tabpanel", { name: /^Approvals/ }).getByRole("cell", { name: reference, exact: true }).click();
    const sheet = page.getByRole("dialog", { name: `Expense request ${reference}` });
    await sheet.getByRole("button", { name: "Pay now..." }).click();
    const pay = page.getByRole("dialog", { name: `Approve and pay ${reference}?` });
    await expect(pay.getByLabel("Budget head")).toContainText("Equipment");
    await pay.getByRole("button", { name: "Approve and pay" }).click();
    await expect(pay).toBeHidden();
    await expect(sheet.getByRole("list", { name: "Request progress" })).toContainText("Paid");
    await expect.poll(() => sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    // Member accounts list Misbah under Other with the amount paid.
    await main(page).getByRole("tab", { name: "Member accounts" }).click();
    const accounts = main(page).getByRole("table", { name: "Member expense accounts by project" });
    const otherRow = accounts.getByRole("row").filter({ hasText: "Other (not a project)" }).filter({ hasText: "Misbah Khan" });
    await expect(otherRow).toContainText("৳3,200.00");

    // Misbah sees it in My account, apart from salary.
    await switchViewer(page, /^Misbah Khan/);
    await main(page).getByRole("tab", { name: "My account" }).click();
    const mineAccount = main(page).getByRole("table", { name: "My expense account by project" });
    await expect(mineAccount.getByRole("row").filter({ hasText: "Other (not a project)" })).toContainText("৳3,200.00");
    await expect(mineAccount.getByRole("row").filter({ hasText: "Scriptor" })).toBeVisible();
  });
});
