import { expect, main, people, setMock, softNavigate, test } from "../fixtures";

// Finance v2 phase 4: the Documents page is gone. Certificates are issued from the person's
// Documents tab in People, offer letters as part of an invite, payslips live in Finance.
test.describe("Issue a document", () => {
  test("an Admin issues an employment certificate from a person's Documents tab and its reference verifies", async ({ page }) => {
    await setMock(page, { viewerId: people.farhan });
    await page.goto("/people/view/?id=usr_misbah");
    await main(page).getByRole("tab", { name: "Documents" }).click();
    await expect(page).toHaveURL(/tab=documents/);
    await expect(main(page).getByRole("heading", { name: "Documents", level: 2 })).toBeVisible();
    await main(page).getByRole("link", { name: "Issue document" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Issue a document" })).toBeVisible();
    const steps = main(page).getByRole("list", { name: "Steps to issue a document" });

    // 1. Type. Payslips come from payroll, and salary certificates are for Superadmins.
    await expect(main(page).getByRole("heading", { name: "Step 1 of 4: Choose the document type" })).toBeVisible();
    await expect(main(page).getByRole("radio", { name: /^Payslip/ })).toHaveCount(0);
    await expect(main(page).getByRole("radio", { name: /^Salary certificate/ })).toHaveCount(0);
    await main(page).getByRole("radio", { name: "Employment certificate" }).check();
    await main(page).getByRole("button", { name: "Continue" }).click();

    // 2. Entity
    await expect(main(page).getByRole("heading", { name: "Step 2 of 4: Choose the issuing entity" })).toBeVisible();
    await main(page).getByRole("radio", { name: "Solutions" }).check();
    await main(page).getByRole("button", { name: "Continue" }).click();

    // 3. Details, filled from the profile. The person was chosen by opening their profile.
    await expect(main(page).getByRole("heading", { name: "Step 3 of 4: Fill in the details" })).toBeVisible();
    await expect(main(page).getByLabel("Position")).toHaveValue("Software Developer");
    await main(page).getByLabel(/^Purpose/).fill("a bank account application");
    await main(page).getByRole("button", { name: "Continue" }).click();

    // 4. Preview
    await expect(main(page).getByRole("heading", { name: "Step 4 of 4: Check the preview" })).toBeVisible();
    await expect(steps.getByRole("button", { name: /^Type , done Employment certificate/ })).toBeVisible();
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
    await expect(issued).toContainText("Settings, Documents");

    // Back on the person's Documents tab, the new certificate is listed.
    await main(page).getByRole("link", { name: "Open Misbah Khan's documents" }).click();
    await expect(main(page).getByRole("table", { name: "Misbah Khan's documents" })).toContainText(reference);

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

  test("a Superadmin issues an offer letter to someone who has not joined, and the invite goes out", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/people/issue/?person=usr_ruma&invite=1");
    await expect(page.getByRole("heading", { level: 1, name: "Issue a letter with the invite" })).toBeVisible();
    // Only the letters that go with an invite.
    await expect(main(page).getByRole("radio")).toHaveCount(2);
    await main(page).getByRole("radio", { name: "Offer letter" }).check();
    await main(page).getByRole("button", { name: "Continue" }).click();
    await main(page).getByRole("radio", { name: "Lab" }).check();
    await main(page).getByRole("button", { name: "Continue" }).click();

    await expect(main(page).getByRole("heading", { name: "Step 3 of 4: Fill in the details" })).toBeVisible();
    await main(page).getByLabel(/^Start date/).fill("2026-12-01");
    await main(page).getByLabel(/^Monthly gross salary/).fill("45000");
    await main(page).getByLabel(/^Probation period/).fill("3 months");
    await main(page).getByLabel(/^Reports to/).fill("Ayesha Rahman");
    await main(page).getByLabel(/^Accept by/).fill("2026-11-30");
    await main(page).getByRole("button", { name: "Continue" }).click();

    await expect(main(page).getByRole("heading", { name: "Step 4 of 4: Check the preview" })).toBeVisible();
    await expect(main(page).getByText(/gets the invite email with a link to it/)).toBeVisible();
    await main(page).getByRole("button", { name: "Issue document" }).click();
    const issued = main(page).getByRole("status", { name: "Offer letter issued" });
    await expect(issued).toContainText("Invite sent to ruma@big-matrix.com");
  });

  test("inviting with a letter opens the letter step for the new person", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/people/");
    await main(page).getByRole("button", { name: "Invite person" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Invite a person" });
    await dialog.getByLabel("Full name").fill("Lina Das");
    await dialog.getByLabel("Work email").fill("lina@big-matrix.com");
    await dialog.getByLabel("Role").selectOption({ index: 1 });
    await dialog.getByRole("checkbox", { name: "Solutions" }).check();
    await dialog.getByRole("checkbox", { name: "Issue an offer or appointment letter first" }).check();
    await dialog.getByRole("button", { name: "Continue to letter" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Issue a letter with the invite" })).toBeVisible();
    await expect(page).toHaveURL(/\/people\/issue\/\?person=.+&invite=1/);
    await expect(main(page).getByRole("radio", { name: "Offer letter" })).toBeVisible();
    await expect(main(page).getByRole("radio", { name: "Appointment letter" })).toBeVisible();
    await expect(main(page).getByRole("radio", { name: "Experience certificate" })).toHaveCount(0);
  });

  test("old Documents addresses go to the new places", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/documents/");
    await expect(page).toHaveURL(/\/settings\/\?tab=documents$/);
    await expect(main(page).getByRole("heading", { name: "Documents", level: 2 })).toBeVisible();
    await expect(main(page).getByRole("heading", { name: "Issued to you" })).toBeVisible();

    await setMock(page, { viewerId: people.farhan });
    await page.goto("/documents/hub/");
    await expect(page).toHaveURL(/\/people\/$/);
    await page.goto("/documents/issue/?draft=doc_s12");
    await expect(page).toHaveURL(/\/people\/issue\/\?draft=doc_s12$/);
    await expect(page.getByRole("heading", { level: 1, name: "Issue a document" })).toBeVisible();
  });

  test("Documents is gone from the navigation, and Finance lists payslips for Superadmins", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/finance/documents/");
    await expect(page.getByRole("heading", { level: 1, name: "Finance documents" })).toBeVisible();
    await expect(main(page).getByRole("table", { name: "Payslips" })).toContainText("Payslip");
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Documents", exact: true })).toHaveCount(0);

    await setMock(page, { viewerId: people.farhan });
    await page.goto("/finance/documents/");
    await expect(page.getByRole("heading", { level: 1, name: "You do not have access to this page" })).toBeVisible();
  });

  test("an unknown reference is not genuine", async ({ page }) => {
    await page.goto("/verify/?ref=BMS/HR/2026/9999");
    await expect(page.getByRole("heading", { level: 1, name: "Verify a document" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "We could not find this document" })).toBeVisible();
    await expect(page.getByText("No document has the reference BMS/HR/2026/9999.")).toBeVisible();
    await expect(page.getByRole("region", { name: "This document is genuine" })).toHaveCount(0);
  });
});
