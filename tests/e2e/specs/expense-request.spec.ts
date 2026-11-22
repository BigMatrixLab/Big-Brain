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
    // Without a budget head the payment is refused with a hint.
    const head = pay.getByLabel("Budget head");
    await pay.getByRole("button", { name: "Mark paid" }).click();
    await expect(head).toHaveAttribute("aria-invalid", "true");
    await expect(pay.getByText("Pick the budget head the money came from.")).toBeVisible();
    await chooseOption(page, head, { index: 1 });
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
});
