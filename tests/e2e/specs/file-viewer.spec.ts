import { expect, people, setMock, test } from "../fixtures";
import type { Page } from "@playwright/test";

/** A PDF with a text line on each page. Offsets are computed so pdf.js opens it without repair. */
function pdfWithPages(count: number): Buffer {
  // 1 catalog, 2 page tree, 3 font, then a page object and its content stream per page.
  const kids = Array.from({ length: count }, (_, i) => `${4 + i * 2} 0 R`).join(" ");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${kids}] /Count ${count} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  for (let i = 0; i < count; i += 1) {
    const content = `BT /F1 24 Tf 40 100 Td (Hello PDF page ${i + 1}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  }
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

const onePagePdf = () => pdfWithPages(1);

/** A valid 2 x 2 PNG. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4EIwESMolGF9FUIAMFEAwHdEwSzAAAAAElFTkSuQmCC", "base64");

/** Opens a funding call and attaches the files; returns the call's sheet. */
async function attach(page: Page, files: Array<{ name: string; mimeType: string; buffer: Buffer }>) {
  await setMock(page, { viewerId: people.tanvir });
  await page.goto("/fund-tracker/?card=opp_asr");
  const sheet = page.getByRole("dialog", { name: "Speech data for Bangla ASR" });
  await expect(sheet).toBeVisible();
  await sheet.locator('input[type="file"]').first().setInputFiles(files);
  for (const f of files) await expect(sheet.getByRole("button", { name: f.name, exact: true })).toBeVisible();
  return sheet;
}

test.describe("File viewer", () => {
  test("a PDF opens in the viewer, downloads, and Escape closes it and returns focus", async ({ page }) => {
    const sheet = await attach(page, [{ name: "plan.pdf", mimeType: "application/pdf", buffer: onePagePdf() }]);
    const opener = sheet.getByRole("button", { name: "plan.pdf", exact: true });
    await opener.focus();
    await page.keyboard.press("Enter");

    const viewer = page.getByRole("dialog", { name: "plan.pdf" });
    await expect(viewer).toBeVisible();
    await expect(viewer.locator("canvas").first()).toBeVisible({ timeout: 15_000 });
    await expect(viewer.getByText("Page 1 of 1")).toBeVisible();
    const size = await viewer.locator("canvas").first().evaluate((c: HTMLCanvasElement) => ({ w: c.width, h: c.height }));
    expect(size.w).toBeGreaterThan(100);
    expect(size.h).toBeGreaterThan(50);
    await expect(viewer.getByRole("button", { name: "Open in new tab" })).toBeEnabled();

    const [download] = await Promise.all([page.waitForEvent("download"), viewer.getByRole("button", { name: "Download" }).click()]);
    expect(download.suggestedFilename()).toBe("plan.pdf");

    await page.keyboard.press("Escape");
    await expect(viewer).toBeHidden();
    await expect(sheet).toBeVisible();
    await expect(opener).toBeFocused();
  });

  test("a long PDF draws only the pages near the visible area", async ({ page }) => {
    const sheet = await attach(page, [{ name: "long.pdf", mimeType: "application/pdf", buffer: pdfWithPages(60) }]);
    await sheet.getByRole("button", { name: "long.pdf", exact: true }).click();
    const viewer = page.getByRole("dialog", { name: "long.pdf" });
    await expect(viewer.getByText("Page 1 of 60")).toBeVisible({ timeout: 15_000 });
    const pages = viewer.getByRole("img", { name: /^Page \d+$/ });
    await expect(pages).toHaveCount(60);
    const drawn = () => pages.evaluateAll((list) => list.filter((c) => (c as HTMLCanvasElement).width > 0).map((c) => c.getAttribute("aria-label")));
    await expect.poll(async () => (await drawn()).includes("Page 1")).toBe(true);
    const first = await drawn();
    expect(first.length, first.join(", ")).toBeLessThan(20);
    expect(first).not.toContain("Page 60");

    await viewer.getByRole("region", { name: "PDF pages" }).evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await expect.poll(async () => (await drawn()).includes("Page 60")).toBe(true);
    expect(await drawn()).not.toContain("Page 1");
    await expect(viewer.getByText("Page 60 of 60")).toBeVisible();
  });

  test("an image opens in the viewer", async ({ page }) => {
    const sheet = await attach(page, [{ name: "photo.png", mimeType: "image/png", buffer: PNG }]);
    await sheet.getByRole("button", { name: "photo.png", exact: true }).click();
    const viewer = page.getByRole("dialog", { name: "photo.png" });
    await expect(viewer).toBeVisible();
    const image = viewer.getByRole("img", { name: "photo.png" });
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(2);
    await viewer.getByRole("button", { name: "Close" }).click();
    await expect(viewer).toBeHidden();
  });

  test("in chat, the file name opens the viewer and the Download icon downloads", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/chat/?c=ch_scriptor");
    const conversation = page.getByRole("main").getByRole("region", { name: "scriptor", exact: true });
    await conversation.locator('input[type="file"]').setInputFiles([{ name: "chat.png", mimeType: "image/png", buffer: PNG }]);
    await conversation.getByRole("textbox", { name: "Message #scriptor" }).fill("Screenshot attached");
    await conversation.getByRole("button", { name: "Send" }).click();
    const message = conversation.getByRole("article").filter({ hasText: "Screenshot attached" });
    const name = message.getByRole("button", { name: "chat.png", exact: true });
    await expect(name).toBeVisible();

    await name.click();
    const viewer = page.getByRole("dialog", { name: "chat.png" });
    await expect(viewer.getByRole("img", { name: "chat.png" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(viewer).toBeHidden();

    const [download] = await Promise.all([page.waitForEvent("download"), message.getByRole("button", { name: "Download chat.png" }).click()]);
    expect(download.suggestedFilename()).toBe("chat.png");
    await expect(viewer).toBeHidden();
  });

  test("a file the viewer cannot show downloads without opening a dialog", async ({ page }) => {
    const sheet = await attach(page, [{ name: "notes.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: Buffer.from("PK") }]);
    const [download] = await Promise.all([page.waitForEvent("download"), sheet.getByRole("button", { name: "notes.docx", exact: true }).click()]);
    expect(download.suggestedFilename()).toBe("notes.docx");
    await expect(page.getByRole("dialog", { name: "notes.docx" })).toHaveCount(0);
  });

  test("the Download icon on a PDF row downloads instead of opening the viewer", async ({ page }) => {
    const sheet = await attach(page, [{ name: "plan.pdf", mimeType: "application/pdf", buffer: onePagePdf() }]);
    const [download] = await Promise.all([page.waitForEvent("download"), sheet.getByRole("button", { name: "Download plan.pdf" }).click()]);
    expect(download.suggestedFilename()).toBe("plan.pdf");
    await expect(page.getByRole("dialog", { name: "plan.pdf" })).toHaveCount(0);
  });

  test("a file with no content shows an error with Retry and Download", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/documents/");
    // Seeded sample files have no bytes in the mock, so the link cannot be made.
    const open = page.getByRole("button", { name: "CV", exact: true }).first();
    await open.click();
    const viewer = page.getByRole("dialog", { name: "misbah-khan-cv-2026.pdf" });
    await expect(viewer).toBeVisible();
    await expect(viewer.getByRole("alert")).toContainText("Could not open misbah-khan-cv-2026.pdf");
    await expect(viewer.getByRole("button", { name: "Retry" })).toBeVisible();
    await expect(viewer.getByRole("button", { name: "Download" }).first()).toBeVisible();
  });

  test("on a phone the viewer is full screen, its buttons are 44px and Download and Close work by tap @phone", async ({ page, isMobile }) => {
    test.skip(!isMobile, "Phone layout only");
    const sheet = await attach(page, [{ name: "plan.pdf", mimeType: "application/pdf", buffer: onePagePdf() }]);
    await sheet.getByRole("button", { name: "plan.pdf", exact: true }).tap();
    const viewer = page.getByRole("dialog", { name: "plan.pdf" });
    await expect(viewer.locator("canvas").first()).toBeVisible({ timeout: 15_000 });

    const box = await viewer.boundingBox();
    const viewport = page.viewportSize();
    expect(box && viewport).toBeTruthy();
    expect(Math.round(box!.width)).toBe(viewport!.width);
    expect(Math.round(box!.height)).toBe(viewport!.height);

    for (const name of ["Download", "Open in new tab", "Close"]) {
      const size = await viewer.getByRole("button", { name, exact: true }).boundingBox();
      expect(size!.height, name).toBeGreaterThanOrEqual(44);
      expect(size!.width, name).toBeGreaterThanOrEqual(44);
    }

    const [download] = await Promise.all([page.waitForEvent("download"), viewer.getByRole("button", { name: "Download", exact: true }).tap()]);
    expect(download.suggestedFilename()).toBe("plan.pdf");
    await viewer.getByRole("button", { name: "Close", exact: true }).tap();
    await expect(viewer).toBeHidden();
    await expect(sheet).toBeVisible();
  });

  test("Tab stays inside the viewer in order, Escape closes it and focus returns @phone", async ({ page }) => {
    const sheet = await attach(page, [{ name: "plan.pdf", mimeType: "application/pdf", buffer: onePagePdf() }]);
    const opener = sheet.getByRole("button", { name: "plan.pdf", exact: true });
    await opener.focus();
    await page.keyboard.press("Enter");
    const viewer = page.getByRole("dialog", { name: "plan.pdf" });
    await expect(viewer.locator("canvas").first()).toBeVisible({ timeout: 15_000 });

    const focused = () =>
      page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        return el?.getAttribute("aria-label") ?? el?.textContent?.trim() ?? "";
      });
    const order: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      await page.keyboard.press("Tab");
      expect(await viewer.evaluate((d) => d.contains(document.activeElement))).toBe(true);
      order.push(await focused());
    }
    // Close, Download, Open in new tab, the page area, then back to Close.
    const cycle = ["Close", "Download", "Open in new tab", "PDF pages"];
    const start = cycle.indexOf(order[0] ?? "");
    expect(start, order.join(" > ")).toBeGreaterThanOrEqual(0);
    expect(order, order.join(" > ")).toEqual(Array.from({ length: 5 }, (_, i) => cycle[(start + i) % cycle.length]));

    await page.keyboard.press("Escape");
    await expect(viewer).toBeHidden();
    await expect(opener).toBeFocused();
  });
});
