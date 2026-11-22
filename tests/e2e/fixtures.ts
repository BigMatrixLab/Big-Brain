import { test as base, expect, type Locator, type Page } from "@playwright/test";

/**
 * Shared helpers for the end-to-end specs. The app runs on the in-browser mock
 * API, whose data lives in memory and resets on every full page load. Each
 * helper writes localStorage through `page.addInitScript` before the first
 * navigation, and only on the tab's first load, so a flow can then move around
 * with client-side navigation (or a reload) without the setup overwriting it.
 */

export type Scenario = "normal" | "empty" | "error";
export type Theme = "standard" | "fui";
export type Mode = "auto" | "light" | "dark";

export interface MockOptions {
  viewerId?: string;
  scenario?: Scenario;
  delayMs?: number;
}

/** Fixture people (see packages/api-client/src/mock/fixtures.ts). */
export const people = {
  /** COO, Superadmin, 2FA on. The mock's default viewer. */
  tanvir: "usr_tanvir",
  /** CEO, Superadmin, exempt from the Log Book. */
  monir: "usr_monir",
  /** Lead developer, Admin, 2FA on, lead of Scriptor. */
  farhan: "usr_farhan",
  /** Project manager, Admin, 2FA on, one missing Log Book week. */
  rafi: "usr_rafi",
  /** Software developer, Member, no 2FA, member of Scriptor. */
  misbah: "usr_misbah",
  /** Research assistant, Member, no 2FA, one missing Log Book week. */
  nadia: "usr_nadia",
  /** Researcher, Member, no 2FA, no missing weeks. */
  ayesha: "usr_ayesha",
} as const;

/** Mock credentials (apps/web/src/modules/auth/README.md). */
export const credentials = {
  password: "correct-horse-battery",
  code: "123456",
  inviteToken: "demo-invite",
  resetToken: "demo-reset",
} as const;

/** Runs `fn(arg)` before the tab's first page load only. */
async function onFirstLoad<T>(page: Page, key: string, fn: (arg: T) => void, arg: T): Promise<void> {
  await page.addInitScript(
    ({ key, source, arg }) => {
      const flag = `bb.e2e.${key}`;
      if (sessionStorage.getItem(flag)) return;
      sessionStorage.setItem(flag, "1");
      // eslint-disable-next-line no-new-func -- runs the helper's body in the page.
      new Function("arg", `(${source})(arg)`)(arg);
    },
    { key, source: fn.toString(), arg },
  );
}

let mockCalls = 0;

/**
 * Sets the mock scenario, delay and signed-in person before the first load.
 * Every test starts with the defaults (Tanvir, normal, no delay); a later call wins.
 */
export async function setMock(page: Page, options: MockOptions = {}): Promise<void> {
  const settings = { viewerId: people.tanvir, scenario: "normal", delayMs: 0, ...options };
  mockCalls += 1;
  await onFirstLoad(
    page,
    `mock-${mockCalls}`,
    (value: typeof settings) => localStorage.setItem("bb.mock", JSON.stringify(value)),
    settings,
  );
}

/** Sets the theme and mode before the first load, as the theme bootstrap reads them. */
export async function setTheme(page: Page, theme: Theme, mode: Mode = "light"): Promise<void> {
  await onFirstLoad(
    page,
    "theme",
    (value: { theme: Theme; mode: Mode }) => {
      localStorage.setItem("bb.theme", value.theme);
      localStorage.setItem("bb.mode", value.mode);
    },
    { theme, mode },
  );
}

/** Starts the tab signed out (the mock is signed in by default). */
export async function setSignedOut(page: Page): Promise<void> {
  await onFirstLoad(page, "signed-out", () => localStorage.setItem("bb.mock.session", "signed-out"), null);
}

/**
 * Signs in through the sign-in page (and the second step when the account has
 * 2FA), then waits for the app shell. Needs `setSignedOut` before the first load.
 */
export async function signIn(page: Page, email: string, options: { code?: boolean } = {}): Promise<void> {
  await page.goto("/sign-in/");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(credentials.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  if (options.code) {
    await expect(page.getByRole("heading", { level: 1, name: "Check your authenticator" })).toBeVisible();
    await typeCode(page, credentials.code);
  }
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

/** Types a code into a CodeInput group: focus the first digit, then type. */
export async function typeCode(page: Page, code: string, group?: Locator): Promise<void> {
  const scope = group ?? page;
  await scope.getByRole("textbox", { name: /^Digit 1 of/ }).focus();
  await page.keyboard.type(code);
}

/**
 * Client-side navigation through the Next.js router (`window.next.router`), for
 * pages the app does not link to from the current screen. A `page.goto` would
 * reload and reset the in-memory mock data.
 */
export async function softNavigate(page: Page, path: string): Promise<void> {
  await page.evaluate((href) => {
    const router = (window as unknown as { next?: { router?: { push(href: string): void } } }).next?.router;
    if (!router) throw new Error("The Next.js router is not on window.next");
    router.push(href);
  }, path);
  await page.waitForURL((url) => url.pathname === path.split("?")[0]);
}

/** The page's main landmark. */
export function main(page: Page): Locator {
  return page.getByRole("main");
}

/** Switches the mock viewer through the Help menu's mock data panel, without reloading. */
export async function switchViewer(page: Page, personLabel: RegExp): Promise<void> {
  const panel = page.getByRole("region", { name: "Mock data panel" });
  if (!(await panel.isVisible())) {
    // From the keyboard, like a person using only the keyboard would.
    await page.getByRole("button", { name: "Help" }).press("Enter");
    await page.getByRole("menuitem", { name: /Mock data panel/ }).press("Enter");
  }
  await chooseOption(page, panel.getByRole("combobox", { name: "Signed in as" }), personLabel);
  await panel.getByRole("button", { name: "Close the mock data panel" }).click();
}

interface Fixtures {
  /** Default mock settings (Tanvir, normal data, no delay), applied to every test. */
  setup: void;
}

/*
 * The browser clock is real on purpose. The mock's Log Book runs on its own
 * fixture clock (Wed 18 Nov 2026) and other fixtures are relative to now.
 * Faking the clock (page.clock.install) also fakes requestAnimationFrame,
 * which moves focus hand-offs the app schedules with it out of order.
 */
export const test = base.extend<Fixtures>({
  setup: [
    async ({ page }, use) => {
      await setMock(page);
      await use();
    },
    { auto: true },
  ],
});

export { expect };

/**
 * Picks an option in a Select (the app's own dropdown, not a native select):
 * opens it, then clicks the option by name, or by position with `{ index }`.
 */
export async function chooseOption(page: Page, combobox: Locator, option: string | RegExp | { index: number }): Promise<void> {
  await combobox.click();
  const list = page.getByRole("listbox");
  await expect(list).toBeVisible();
  if (typeof option === "object" && "index" in option) await list.getByRole("option").nth(option.index).click();
  else await list.getByRole("option", { name: option }).click();
  await expect(list).toBeHidden();
}