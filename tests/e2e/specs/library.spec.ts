import type { Page } from "@playwright/test";
import { chooseOption, expect, people, setMock, test } from "../fixtures";

/** A one-page PDF with a text line. Offsets are computed so pdf.js opens it without repair. */
function onePagePdf(label: string): Buffer {
  const content = `BT /F1 24 Tf 40 100 Td (${label}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [4 0 R] /Count 1 >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 5 0 R /Resources << /Font << /F1 3 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const NO_ACCESS = "You do not have access to this page";

async function openLibrary(page: Page, viewerId: string = people.tanvir): Promise<void> {
  await setMock(page, { viewerId });
  await page.goto("/documents/library/");
  await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
}

test.describe("Document Hub library", () => {
  test("a Superadmin adds a document, opens a version, uploads a new one and archives with Undo", async ({ page }) => {
    await openLibrary(page);
    await expect(page.getByRole("row", { name: /NDA with Pathao Ltd/ })).toBeVisible();

    // Add document: the title comes from the file name.
    await page.getByRole("button", { name: "Add document" }).first().click();
    const add = page.getByRole("dialog", { name: "Add document" });
    await expect(add).toBeVisible();
    await add.locator('input[type="file"]').setInputFiles({ name: "Acme supply agreement.pdf", mimeType: "application/pdf", buffer: onePagePdf("Version one") });
    await expect(add.getByLabel("Title")).toHaveValue("Acme supply agreement");

    // Validation on blur says how to fix it.
    await add.getByLabel("Title").fill("");
    await add.getByLabel("Counterparty").focus();
    await expect(add.getByText(/Enter a title/)).toBeVisible();
    await add.getByLabel("Title").fill("Acme supply agreement");
    await expect(add.getByText(/Enter a title/)).toBeHidden();

    // A category is required.
    await add.getByRole("button", { name: "Add document" }).click();
    await expect(add.getByText("Choose a category, such as Contract.")).toBeVisible();
    await chooseOption(page, add.getByRole("combobox", { name: "Category" }), "Contract");
    await add.getByLabel("Counterparty").fill("Acme Ltd");
    await add.getByLabel("Tags").fill("supplier, 2026");
    await add.getByRole("button", { name: "Add document" }).click();
    await expect(add).toBeHidden();
    await expect(page.getByText("Document added")).toBeVisible();

    // It appears in the list.
    const row = page.getByRole("row", { name: /Acme supply agreement/ });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Contract");
    await expect(row).toContainText("No expiry");

    // Its sheet shows the details and opens the file in the viewer.
    await row.click();
    const sheet = page.getByRole("dialog", { name: "Acme supply agreement" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText("Acme Ltd")).toBeVisible();
    await expect(sheet.getByText("supplier", { exact: true })).toBeVisible();
    await expect(sheet.getByRole("region", { name: "Versions" }).getByText("Version 1")).toBeVisible();
    await expect(sheet.getByRole("region", { name: "History" }).getByText("Added the document")).toBeVisible();
    const open = sheet.getByRole("button", { name: "Open Acme supply agreement.pdf, version 1" });
    await open.click();
    const viewer = page.getByRole("dialog", { name: "Acme supply agreement.pdf" });
    await expect(viewer).toBeVisible();
    await expect(viewer.locator("canvas").first()).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press("Escape");
    await expect(viewer).toBeHidden();
    await expect(sheet).toBeVisible();

    // Upload new version.
    await sheet.getByRole("button", { name: "Upload new version" }).click();
    const upload = page.getByRole("dialog", { name: "Upload new version" });
    await upload.getByRole("button", { name: "Upload version" }).click();
    await expect(upload.getByText(/Choose the new file/)).toBeVisible();
    await upload.locator('input[type="file"]').setInputFiles({ name: "Acme supply agreement signed.pdf", mimeType: "application/pdf", buffer: onePagePdf("Version two") });
    await upload.getByLabel("Note").fill("Signed copy");
    await upload.getByRole("button", { name: "Upload version" }).click();
    await expect(upload).toBeHidden();
    const versions = sheet.getByRole("region", { name: "Versions" });
    await expect(versions.getByText("Version 2")).toBeVisible();
    await expect(versions.getByText("Signed copy")).toBeVisible();
    await expect(versions.getByText("Current")).toHaveCount(1);
    await expect(sheet.getByRole("region", { name: "History" }).getByText("Uploaded version 2")).toBeVisible();

    // Archive, then Undo.
    await sheet.getByRole("button", { name: "Archive document" }).click();
    await expect(sheet.getByRole("button", { name: "Restore document" })).toBeVisible();
    await expect(sheet.getByText(/Archived on/)).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(sheet.getByRole("button", { name: "Archive document" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Restore document" })).toBeHidden();
    await expect(sheet.getByRole("region", { name: "History" }).getByText("Restored the document")).toBeVisible();

    // Edit details.
    await sheet.getByRole("button", { name: "Edit details" }).click();
    const edit = page.getByRole("dialog", { name: "Edit details" });
    await edit.getByLabel("Title").fill("Acme supply agreement 2026");
    await edit.getByRole("button", { name: "Save details" }).click();
    await expect(edit).toBeHidden();
    await expect(sheet.getByRole("heading", { name: "Acme supply agreement 2026" })).toBeVisible();
  });

  test("filters narrow the list and expiry reads as an icon and a word", async ({ page }) => {
    await openLibrary(page);
    const pathao = page.getByRole("row", { name: /NDA with Pathao Ltd/ });
    const buet = page.getByRole("row", { name: /MoU with BUET/ });
    await expect(pathao).toContainText("Expires in 12 days");
    await expect(page.getByRole("row", { name: /Trade licence/ })).toContainText("Expired");
    await expect(buet).toBeVisible();

    // Expiring in 30 days.
    const expiring = page.getByRole("button", { name: "Expiring in 30 days" });
    await expiring.click();
    await expect(expiring).toHaveAttribute("aria-pressed", "true");
    await expect(pathao).toBeVisible();
    await expect(page.getByRole("row", { name: /ICT Division grant award letter/ })).toBeVisible();
    await expect(buet).toBeHidden();
    await expect(page.getByRole("row", { name: /Trade licence/ })).toBeHidden();
    await expiring.click();
    await expect(buet).toBeVisible();

    // Entity: Company hides Lab-only documents.
    await chooseOption(page, page.getByRole("combobox", { name: "Entity" }), /^Company$/);
    await expect(pathao).toBeVisible();
    await expect(buet).toBeHidden();
    await page.getByRole("button", { name: "Clear filters" }).first().click();
    await expect(buet).toBeVisible();

    // Category and search.
    await chooseOption(page, page.getByRole("combobox", { name: "Category" }), "MoU");
    await expect(buet).toBeVisible();
    await expect(pathao).toBeHidden();
    await page.getByRole("button", { name: "Clear filters" }).first().click();
    await page.getByRole("textbox", { name: "Search the library" }).fill("zzzz nothing");
    await expect(page.getByText(/No documents match/).first()).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).first().click();
    await expect(buet).toBeVisible();

    // Managers can look at archived documents.
    await expect(page.getByRole("button", { name: "Archived", exact: true })).toBeVisible();
  });

  test("a Member sees only the document shared through their project, and cannot change it", async ({ page }) => {
    await openLibrary(page, people.misbah);
    await expect(page.getByRole("row", { name: /Scriptor development agreement/ })).toBeVisible();
    await expect(page.getByRole("row", { name: /NDA with Pathao Ltd/ })).toBeHidden();
    await expect(page.getByRole("row", { name: /Disbursement request/ })).toBeHidden();
    await expect(page.getByRole("button", { name: "Add document" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Archived", exact: true })).toHaveCount(0);

    await page.getByRole("row", { name: /Scriptor development agreement/ }).click();
    const sheet = page.getByRole("dialog", { name: "Scriptor development agreement" });
    await expect(sheet.getByRole("region", { name: "Versions" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Open scriptor-agreement-v1.pdf, version 1" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: /Edit details|Upload new version|Archive document/ })).toHaveCount(0);
  });

  test("a Member with no shared document does not see the Library", async ({ page }) => {
    await setMock(page, { viewerId: people.nadia });
    await page.goto("/documents/");
    await expect(page.getByRole("heading", { level: 1, name: "My documents" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open Library" })).toHaveCount(0);

    await page.goto("/documents/library/");
    await expect(page.getByText(NO_ACCESS)).toBeVisible();
    await expect(page.getByRole("button", { name: "Add document" })).toHaveCount(0);

    // And the link is there for someone who may open it.
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/documents/");
    await expect(page.getByRole("link", { name: "Open Library" })).toBeVisible();
  });

  test("an Admin manages the categories in Settings, from the keyboard too", async ({ page }) => {
    await setMock(page, { viewerId: people.farhan });
    await page.goto("/settings/?tab=library");
    const list = page.getByRole("list", { name: "Categories" });
    await expect(list.getByRole("listitem")).toHaveCount(8);

    // Add.
    await page.getByRole("button", { name: "Add category" }).click();
    await expect(page.getByText(/Enter a category name/)).toBeVisible();
    await page.getByLabel("New category").fill("MoU");
    await page.getByRole("button", { name: "Add category" }).click();
    await expect(page.getByText(/already used/)).toBeVisible();
    await page.getByLabel("New category").fill("Policy");
    await page.getByRole("button", { name: "Add category" }).click();
    await expect(list.getByRole("listitem")).toHaveCount(9);
    await expect(list.getByRole("listitem").last()).toContainText("Policy");

    // Reorder with the keyboard: focus stays on the button that was pressed.
    const up = page.getByRole("button", { name: "Move Policy up" });
    await up.focus();
    await page.keyboard.press("Enter");
    await expect(list.getByRole("listitem").nth(7)).toContainText("Policy");
    await expect(up).toBeFocused();
    await expect(page.getByRole("button", { name: "Move MoU up" })).toBeDisabled();

    // Rename.
    await page.getByRole("button", { name: "Rename Policy" }).click();
    await page.getByLabel("New name for Policy").fill("Policies");
    await page.getByRole("button", { name: "Save name" }).click();
    await expect(list.getByRole("listitem").nth(7)).toContainText("Policies");

    // Retire and bring back.
    await page.getByRole("button", { name: "Retire Policies" }).click();
    await expect(list.getByRole("listitem").nth(7)).toContainText("Retired");
    await page.getByRole("button", { name: "Bring back Policies" }).click();
    await expect(list.getByRole("listitem").nth(7)).not.toContainText("Retired");
  });

  test("a Member does not get the Library categories section", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/settings/?tab=library");
    await expect(page.getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name: /Library categories/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add category" })).toHaveCount(0);
  });

  test("on a phone the list is cards, and the buttons are big enough to tap @phone", async ({ page }) => {
    await openLibrary(page);
    const cards = page.getByRole("list", { name: "Documents" });
    const phone = (page.viewportSize()?.width ?? 1280) < 500;
    if (!phone) {
      // The same test runs on desktop, where the table shows and the cards do not.
      await expect(page.getByRole("table")).toBeVisible();
      await expect(cards).toBeHidden();
      return;
    }
    await expect(cards).toBeVisible();
    await expect(page.getByRole("table")).toBeHidden();
    const card = cards.getByRole("button", { name: /NDA with Pathao Ltd/ });
    await expect(card).toContainText("Expires in 12 days");

    const add = await page.getByRole("button", { name: "Add document" }).first().boundingBox();
    expect(add?.height ?? 0).toBeGreaterThanOrEqual(44);
    const cardBox = await card.boundingBox();
    expect(cardBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(390);

    await card.click();
    const sheet = page.getByRole("dialog", { name: "NDA with Pathao Ltd" });
    await expect(sheet).toBeVisible();
    for (const name of ["Edit details", "Upload new version", "Archive document"]) {
      const box = await sheet.getByRole("button", { name }).boundingBox();
      expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44);
    }
  });
  test("a link with ?doc= opens that document's sheet, and closing it clears the link", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/documents/library/?doc=lib_nda_pathao");
    const sheet = page.getByRole("dialog", { name: /NDA with Pathao Ltd/ });
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(page).not.toHaveURL(/doc=/);
  });
});
