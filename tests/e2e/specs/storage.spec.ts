import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, people, setMock, test } from "../fixtures";

const GB = 1024 ** 3;
const TOTAL_FILES = "1,214";

async function openStorage(page: Page, viewerId: string = people.tanvir): Promise<void> {
  await setMock(page, { viewerId });
  await page.goto("/settings/?tab=storage");
}

/** The mock reports this many bytes (packages/api-client/src/modules/storage.ts, "bb.mock.storageBytes"). */
async function setStorageBytes(page: Page, bytes: number): Promise<void> {
  await page.addInitScript((value) => localStorage.setItem("bb.mock.storageBytes", String(value)), bytes);
}

/**
 * Replaces showDirectoryPicker with an in-memory folder. `window.__saved` maps each saved path to its size,
 * and survives nothing: it lives in the page.
 */
async function stubDirectoryPicker(page: Page, options: { writeMs?: number } = {}): Promise<void> {
  await page.addInitScript((writeMs) => {
    const saved = new Map<string, number>();
    const folders = new Set<string>();
    const notFound = () => new DOMException("Not found", "NotFoundError");
    const folder = (prefix: string): unknown => ({
      kind: "directory",
      async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
        const path = `${prefix}${name}/`;
        if (!opts?.create && !folders.has(path)) throw notFound();
        folders.add(path);
        return folder(path);
      },
      async getFileHandle(name: string, opts?: { create?: boolean }) {
        const path = `${prefix}${name}`;
        if (!saved.has(path) && !opts?.create) throw notFound();
        return {
          async getFile() {
            return { size: saved.get(path) ?? 0 };
          },
          async createWritable() {
            let size = 0;
            return {
              async write(blob: Blob) {
                size = blob.size;
                if (writeMs) await new Promise((r) => setTimeout(r, writeMs));
              },
              async close() {
                saved.set(path, size);
              },
            };
          },
        };
      },
    });
    (window as unknown as { __saved: Map<string, number> }).__saved = saved;
    (window as unknown as { showDirectoryPicker: () => Promise<unknown> }).showDirectoryPicker = async () => folder("");
  }, options.writeMs ?? 0);
}

const savedPaths = (page: Page) => page.evaluate(() => [...(window as unknown as { __saved: Map<string, number> }).__saved.keys()]);

test.describe("Storage meter and file export", () => {
  test("a Superadmin sees the meter and the module list", async ({ page }) => {
    await openStorage(page);
    await expect(page.getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name: /Storage/ })).toBeVisible();
    await expect(page.getByText(/of 10 GB used/).first()).toBeVisible();
    const meter = page.getByRole("meter", { name: "Storage used" });
    await expect(meter).toHaveAttribute("aria-valuemax", String(10 * GB));
    await expect(meter).toHaveAttribute("aria-valuetext", /3\.\d GB of 10 GB used, 6\.\d GB free/);
    await expect(page.getByText(/6\.\d GB free/).first()).toBeVisible();
    await expect(page.getByText(/Storage is past/)).toBeHidden();

    const modules = page.getByRole("table", { name: "Storage by module" });
    await expect(modules.getByRole("row", { name: /Chat/ })).toBeVisible();
    await expect(modules.getByRole("row", { name: /Library/ })).toBeVisible();
    // Largest first.
    await expect(modules.getByRole("row").nth(1)).toContainText("Chat");
  });

  test("an Admin and a Member do not get the Storage section", async ({ page }) => {
    for (const viewerId of [people.farhan, people.misbah]) {
      await openStorage(page, viewerId);
      await expect(page.getByRole("navigation", { name: "Settings sections" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name: /Storage/ })).toHaveCount(0);
      await expect(page.getByRole("meter")).toHaveCount(0);
    }
  });

  test("past 8 GB a banner says what to do and the meter says so", async ({ page }) => {
    await setStorageBytes(page, 8.6 * GB);
    await openStorage(page);
    await expect(page.getByText(/Storage is past 8 GB/)).toBeVisible();
    await expect(page.getByText(/Export older files/)).toBeVisible();
    await expect(page.getByText("Past 8 GB", { exact: true })).toBeVisible();
    await expect(page.getByRole("meter", { name: "Storage used" })).toHaveAttribute("aria-valuetext", /past the 8 GB warning/);
  });

  test("Download file list as CSV saves every file with its path", async ({ page }) => {
    await openStorage(page);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download file list (CSV)" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^big-brain-files-\d{4}-\d{2}-\d{2}\.csv$/);
    const text = await readFile((await file.path()) as string, "utf8");
    expect(text.startsWith("﻿id,filename,contentType,sizeBytes,sha256,module,bucket,r2Key,createdAt,uploadedBy,entity,project,path")).toBe(true);
    expect(text).toMatch(/Library\/(Company|Lab|Both)\//);
    // Header plus one line per file (no field in the fixture holds a line break).
    expect(text.trim().split("\r\n")).toHaveLength(1214 + 1);
    await expect(page.getByText(/File list saved/)).toBeVisible();
  });

  test("Download file list as JSON", async ({ page }) => {
    await openStorage(page);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download file list (JSON)" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.json$/);
    const rows = JSON.parse(await readFile((await file.path()) as string, "utf8")) as Array<{ path: string }>;
    expect(rows).toHaveLength(1214);
  });

  test("Export all files saves into folders, and skips them next time", async ({ page }) => {
    await stubDirectoryPicker(page);
    await openStorage(page);
    await expect(page.getByText(/Use Chrome or Edge on a computer/)).toBeHidden();

    await page.getByRole("button", { name: "Export all files" }).click();
    await expect(page.getByRole("heading", { name: "Export finished" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(`${TOTAL_FILES} saved, 0 skipped (already there), 0 failed.`)).toBeVisible();
    const paths = await savedPaths(page);
    expect(paths).toHaveLength(1214);
    expect(paths.some((p) => /^Library\/(Company|Lab|Both)\/[^/]+\/[^/]+ \(v\d\)\.[a-z]+$/.test(p))).toBe(true);
    expect(paths.some((p) => /^Chat\/\d{4}-\d{2}\/fil_\d{5}-/.test(p))).toBe(true);

    // Second run: everything is already there with the same size.
    await page.getByRole("button", { name: "Close summary" }).click();
    await page.getByRole("button", { name: "Export all files" }).click();
    await expect(page.getByText(`0 saved, ${TOTAL_FILES} skipped (already there), 0 failed.`)).toBeVisible({ timeout: 20_000 });
  });

  test("Cancel export stops after the current file", async ({ page }) => {
    await stubDirectoryPicker(page, { writeMs: 4 });
    await openStorage(page);
    await page.getByRole("button", { name: "Export all files" }).click();
    await expect(page.getByRole("progressbar", { name: /^Saving \d+ of 1,214 files$/ })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "Cancel export" }).click();
    await expect(page.getByRole("heading", { name: "Export cancelled" })).toBeVisible();
    const paths = await savedPaths(page);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.length).toBeLessThan(1214);
  });

  test("a phone is told to use a computer and can still download the file list @phone", async ({ page, isMobile }) => {
    await openStorage(page);
    await expect(page.getByRole("button", { name: "Download file list (CSV)" })).toBeVisible();
    await expect(page.getByRole("meter", { name: "Storage used" })).toBeVisible();
    if (isMobile) {
      await expect(page.getByText("Use Chrome or Edge on a computer to export files.", { exact: false })).toBeVisible();
      await expect(page.getByRole("button", { name: "Export all files" })).toHaveCount(0);
    } else {
      await expect(page.getByRole("button", { name: "Export all files" })).toBeVisible();
      await expect(page.getByText(/Use Chrome or Edge on a computer/)).toBeHidden();
    }
    // Nothing scrolls sideways at 390 wide.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
