import type { Page } from "@playwright/test";
import { expect, people, setMock, setSignedOut, test } from "../fixtures";

/**
 * Smoke checks on every page in apps/web/src/shared/nav/routes.ts, record
 * pages with a fixture id: exactly one h1, no clickable element without an
 * accessible name, and (on the phone project) no horizontal scroll at 390px.
 */
const APP_PAGES = [
  "/",
  "/dashboard/",
  "/projects/",
  "/projects/view/?id=prj_scriptor",
  "/projects/board/?id=prj_scriptor",
  "/chat/",
  "/chat/?c=ch_scriptor",
  "/meetings/",
  "/meetings/view/?id=mtg_sync",
  "/logbook/",
  "/logbook/team/",
  "/finance/",
  "/finance/fund/?id=fund_sol_operating",
  "/finance/requests/",
  "/finance/salary/",
  "/finance/documents/",
  "/notifications/",
  "/settings/",
  "/settings/?tab=documents",
  "/settings/security/2fa/",
  "/people/",
  "/people/view/?id=usr_misbah",
  "/people/view/?id=usr_misbah&tab=documents",
  "/people/issue/?person=usr_misbah",
  "/people/roles/",
  "/audit/",
  "/no-access/",
];

const PUBLIC_PAGES = [
  "/sign-in/",
  "/forgot-password/",
  "/reset-password/?token=demo-reset",
  "/invite/?token=demo-invite",
  "/verify/?ref=BMS/HR/2026/0101",
  "/offline/",
  "/install/",
  "/a-page-that-does-not-exist/",
];

interface Unnamed {
  tag: string;
  html: string;
}

/**
 * Elements with a React click handler and no accessible name. React keeps an
 * element's props on a `__reactProps$...` key, so the handlers are visible
 * from the DOM. The name is approximated: aria-label, aria-labelledby, title,
 * text, image alt, or a form control's label.
 */
async function unnamedClickables(page: Page): Promise<Unnamed[]> {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    };
    const textOf = (el: Element): string => {
      let text = "";
      for (const node of Array.from(el.childNodes)) {
        if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? "";
        else if (node instanceof Element) {
          if (node.getAttribute("aria-hidden") === "true") continue;
          if (node instanceof HTMLImageElement) text += node.alt;
          else if (node.getAttribute("aria-label")) text += node.getAttribute("aria-label");
          else text += textOf(node);
        }
      }
      return text;
    };
    const nameOf = (el: Element): string => {
      const label = el.getAttribute("aria-label");
      if (label?.trim()) return label;
      const labelledBy = el.getAttribute("aria-labelledby");
      if (labelledBy) {
        const text = labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? "")
          .join(" ");
        if (text.trim()) return text;
      }
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
        const fromLabels = Array.from(el.labels ?? []).map((l) => l.textContent ?? "").join(" ");
        if (fromLabels.trim()) return fromLabels;
        if (el instanceof HTMLInputElement && el.placeholder) return el.placeholder;
      }
      const title = el.getAttribute("title");
      if (title?.trim()) return title;
      return textOf(el);
    };
    const out: { tag: string; html: string }[] = [];
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      const key = Object.keys(el).find((k) => k.startsWith("__reactProps$"));
      if (!key) continue;
      const props = (el as unknown as Record<string, Record<string, unknown> | undefined>)[key];
      if (typeof props?.onClick !== "function") continue;
      // A modal or sheet backdrop closes on click; Escape and the close button are its named equivalents.
      if (el.hasAttribute("data-bb-overlay")) continue;
      if (!visible(el)) continue;
      if (nameOf(el).trim()) continue;
      out.push({ tag: el.tagName.toLowerCase(), html: el.outerHTML.slice(0, 200) });
    }
    return out;
  });
}

async function checkPage(page: Page, path: string): Promise<void> {
  await page.goto(path);
  // Wait for the page to settle: data loaded, no skeletons.
  await expect(page.locator("[aria-busy='true']")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);

  const unnamed = await unnamedClickables(page);
  expect(unnamed, `Clickable elements without a name on ${path}`).toEqual([]);

  const width = page.viewportSize()?.width ?? 0;
  if (width <= 390) {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `Horizontal overflow on ${path} at ${width}px`).toBeLessThanOrEqual(0);
  }
}

test.describe("Accessibility smoke check @phone", () => {
  for (const path of APP_PAGES) {
    test(`app page ${path}`, async ({ page }) => {
      await setMock(page, { viewerId: people.tanvir });
      await checkPage(page, path);
    });
  }

  for (const path of PUBLIC_PAGES) {
    test(`public page ${path}`, async ({ page }) => {
      await setSignedOut(page);
      await checkPage(page, path);
    });
  }

  test("a Member's no-access pages have one h1", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    for (const path of ["/dashboard/", "/finance/", "/finance/fund/?id=fund_sol_operating", "/people/roles/", "/audit/"]) {
      await checkPage(page, path);
    }
  });
});
