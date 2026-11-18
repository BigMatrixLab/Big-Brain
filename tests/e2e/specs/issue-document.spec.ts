import { expect, main, people, setMock, softNavigate, test } from "../fixtures";

test.describe("Issue a document", () => {
  test("an Admin issues an employment certificate and its reference verifies", async ({ page }) => {
    await setMock(page, { viewerId: people.farhan });
    await page.goto("/documents/issue/");
    await expect(page.getByRole("heading", { level: 1, name: "Issue a document" })).toBeVisible();
    const steps = main(page).getByRole("list", { name: "Steps to issue a document" });

    // 1. Type
    await expect(main(page).getByRole("heading", { name: "Step 1 of 5: Choose the document type" })).toBeVisible();
    await main(page).getByRole("radio", { name: "Employment certificate" }).check();
    await main(page).getByRole("button", { name: "Continue" }).click();

    // 2. Entity
    await expect(main(page).getByRole("heading", { name: "Step 2 of 5: Choose the issuing entity" })).toBeVisible();
    await main(page).getByRole("radio", { name: "Solutions" }).check();
    await main(page).getByRole("button", { name: "Continue" }).click();

    // 3. Person
    await expect(main(page).getByRole("heading", { name: "Step 3 of 5: Choose the person" })).toBeVisible();
    await main(page).getByRole("textbox", { name: "Find a person" }).fill("Misbah");
    await main(page).getByRole("radio", { name: "Misbah Khan" }).check();
    await main(page).getByRole("button", { name: "Continue" }).click();

    // 4. Details, filled from the profile
    await expect(main(page).getByRole("heading", { name: "Step 4 of 5: Fill in the details" })).toBeVisible();
    await expect(main(page).getByLabel("Position")).toHaveValue("Software Developer");
    await main(page).getByLabel(/^Purpose/).fill("a bank account application");
    await main(page).getByRole("button", { name: "Continue" }).click();

    // 5. Preview
    await expect(main(page).getByRole("heading", { name: "Step 5 of 5: Check the preview" })).toBeVisible();
    await expect(steps.getByRole("button", { name: /^Person , done Misbah Khan/ })).toBeVisible();
    const preview = main(page).getByRole("article", { name: "Employment certificate for Misbah Khan" });
    await expect(preview).toContainText("Big-Matrix Solutions");
    const notice = main(page).getByRole("heading", { name: /^Reference .+ is assigned when you issue$/ });
    const reference = ((await notice.innerText()).match(/Reference (\S+) is assigned/) ?? [])[1] ?? "";
    expect(reference).toMatch(/^BMS\/HR\/\d{4}\/\d{4}$/);
    await expect(preview.getByRole("img", { name: `QR code to verify ${reference}` })).toBeVisible();

    await main(page).getByRole("button", { name: "Issue document" }).click();
    const issued = main(page).getByRole("status", { name: "Employment certificate issued" });
    await expect(issued).toBeVisible();
    await expect(issued).toContainText(`Reference ${reference}`);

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
