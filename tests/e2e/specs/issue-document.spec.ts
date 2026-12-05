import { expect, people, setMock, softNavigate, test } from "../fixtures";

test.describe("Issue a document", () => {
  test("an Admin issues an employment certificate and its reference verifies", async ({ page }) => {
    await setMock(page, { viewerId: people.farhan });
    // Old links to the issue page open the issue sheet on the Document Hub.
    await page.goto("/documents/issue/");
    await expect(page.getByRole("heading", { level: 1, name: "Documents" })).toBeVisible();
    const sheet = page.getByRole("dialog", { name: "Issue a document" });
    const steps = sheet.getByRole("list", { name: "Steps to issue a document" });
    // 1. Type, entity and person on one screen
    await sheet.getByRole("combobox", { name: "Document type" }).click();
    await page.getByRole("option", { name: "Employment certificate" }).click();
    await sheet.getByRole("radio", { name: "Company" }).check();
    await sheet.getByRole("combobox", { name: "Person" }).click();
    await page.getByRole("textbox", { name: "Search people" }).fill("Misbah");
    await page.getByRole("option", { name: /^Misbah Khan/ }).click();
    await sheet.getByRole("button", { name: "Continue" }).click();
    // 2. Details, filled from the profile
    await expect(sheet.getByRole("heading", { name: "Step 2 of 3: Fill in the details" })).toBeVisible();
    await expect(sheet.getByLabel("Position")).toHaveValue("Software Developer");
    await sheet.getByLabel(/^Purpose/).fill("a bank account application");
    await sheet.getByRole("button", { name: "Continue" }).click();
    // 3. Preview
    await expect(sheet.getByRole("heading", { name: "Step 3 of 3: Check the preview" })).toBeVisible();
    await expect(steps.getByRole("button", { name: /^What and for whom , done/ })).toBeVisible();
    const preview = sheet.getByRole("article", { name: "Employment certificate for Misbah Khan" });
    await expect(preview).toContainText("Big-Matrix Solutions");
    const notice = sheet.getByRole("heading", { name: /^Reference .+ is assigned when you issue$/ });
    const reference = ((await notice.innerText()).match(/Reference (\S+) is assigned/i) ?? [])[1] ?? "";
    expect(reference.toUpperCase()).toMatch(/^BMS\/HR\/\d{4}\/\d{4}$/);
    await sheet.getByRole("button", { name: "Issue document" }).click();
    const issued = sheet.getByRole("status", { name: "Employment certificate issued" });
    await expect(issued).toBeVisible();
    await expect(issued).toContainText(reference);
    // It is filed under HR letters and opens in the document sheet.
    await sheet.getByRole("button", { name: "Open document" }).click();
    await expect(page.getByRole("dialog").getByText(reference, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    // The public verify page knows it. Navigate inside the app so the mock keeps the new document.
    await softNavigate(page, "/verify/");
    await expect(page.getByRole("heading", { level: 1, name: "Verify a document" })).toBeVisible();
    await page.getByLabel("Reference number").fill(reference.toLowerCase());
    await page.getByRole("button", { name: "Check document" }).click();

    const result = page.getByRole("region", { name: "This document is genuine" });
    await expect(result).toBeVisible();
    await expect(result.getByRole("definition").filter({ hasText: reference })).toBeVisible();
    await expect(result).toContainText("Employment certificate");
    await expect(result).toContainText("M. K. (initials only)");
    await expect(result).not.toContainText("Misbah");
  });

  test("an unknown reference is not genuine", async ({ page }) => {
    await page.goto("/verify/?ref=BMS/HR/2026/9999");
    await expect(page.getByRole("heading", { level: 1, name: "Verify a document" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "We could not find this document" })).toBeVisible();
    await expect(page.getByText("No document has the reference BMS/HR/2026/9999.")).toBeVisible();
    await expect(page.getByRole("region", { name: "This document is genuine" })).toHaveCount(0);
  });
});
