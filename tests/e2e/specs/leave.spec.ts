import type { Page } from "@playwright/test";
import { chooseOption, expect, main, people, setMock, softNavigate, switchViewer, test } from "../fixtures";

// The mock's "today" is Wed 18 Nov 2026. Sun 6 and Mon 7 Dec 2026 are two working days with no holiday.
const FIRST = "2026-12-06";
const LAST = "2026-12-07";
const REASON = "Family wedding out of town";

/** Opens "Ask for leave", asks for two days of casual leave and waits for the dialog to close. */
async function askForTwoDays(page: Page): Promise<void> {
  await main(page).getByRole("button", { name: "Ask for leave" }).first().click();
  const form = page.getByRole("dialog", { name: "Ask for leave" });
  await expect(form).toBeVisible();
  await chooseOption(page, form.getByRole("combobox", { name: "Leave type" }), "Casual");
  await form.getByLabel("First day").fill(FIRST);
  await form.getByLabel("Last day").fill(LAST);
  // The form shows what the request uses and what is left after it.
  await expect(form.getByTestId("leave-preview")).toContainText("Uses 2 days. 8 days left after.");
  await form.getByLabel("Reason").fill(REASON);
  await form.getByRole("button", { name: "Send request" }).click();
  await expect(form).toBeHidden();
}

test.describe("Leave", () => {
  test("a Member asks for 2 days of casual leave and sees it pending @phone", async ({ page, isMobile }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/leave/");
    await expect(page.getByRole("heading", { level: 1, name: "Leave" })).toBeVisible();
    // Casual: 10 days a year, none used yet.
    await expect(main(page).getByText("Casual leave left")).toBeVisible();
    await expect(main(page).getByText("0 days used").first()).toBeVisible();

    // Sending with nothing filled in points at what is missing.
    await main(page).getByRole("button", { name: "Ask for leave" }).first().click();
    const form = page.getByRole("dialog", { name: "Ask for leave" });
    await form.getByRole("button", { name: "Send request" }).click();
    await expect(form.getByLabel("Reason")).toHaveAttribute("aria-invalid", "true");
    await page.keyboard.press("Escape");
    await expect(form).toBeHidden();

    await askForTwoDays(page);
    await expect(page.getByText("Request sent")).toBeVisible();

    // The request shows as pending (an icon and the word) and the balance shows 2 days pending.
    const mine = main(page).getByRole(isMobile ? "list" : "table", { name: "My leave requests" });
    await expect(mine).toContainText("Pending");
    await expect(mine).toContainText("Sun 6 Dec 2026 to Mon 7 Dec 2026");
    await expect(main(page).getByText(/2 days pending/)).toBeVisible();
  });

  test("a Superadmin approves it, it shows on the team calendar and the balance drops", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/leave/");
    await askForTwoDays(page);

    // Tanvir (Superadmin) approves it from the Requests tab.
    await switchViewer(page, /^Tanvir Hasan/);
    await main(page).getByRole("tab", { name: /^Requests/ }).click();
    const waiting = main(page).getByRole("table", { name: "Leave requests waiting for a decision" });
    const row = waiting.getByRole("row").filter({ hasText: "Misbah Khan" });
    await expect(row).toContainText("Pending");
    await row.getByRole("button", { name: "Approve Misbah Khan's request" }).click();
    await expect(page.getByText("Leave approved")).toBeVisible();
    await expect(waiting.getByRole("row").filter({ hasText: "Misbah Khan" })).toHaveCount(0);
    const decided = main(page).getByRole("table", { name: "Decided leave requests" });
    await expect(decided.getByRole("row").filter({ hasText: "Misbah Khan" }).first()).toContainText("Approved");

    // The team calendar shows Misbah on both days, with the type for a Superadmin.
    await softNavigate(page, "/leave/?tab=calendar&month=2026-12");
    await expect(main(page).getByRole("heading", { level: 2, name: "December 2026" })).toBeVisible();
    await expect(main(page).getByRole("list", { name: "Off on Sun 6 Dec 2026" })).toContainText("Misbah Khan, Casual");
    await expect(main(page).getByRole("list", { name: "Off on Mon 7 Dec 2026" })).toContainText("Misbah Khan, Casual");

    // Back as Misbah: approved, and 8 of 10 casual days are left.
    await switchViewer(page, /^Misbah Khan/);
    await main(page).getByRole("tab", { name: /^My leave/ }).click();
    await expect(main(page).getByText("8 days").first()).toBeVisible();
    await expect(main(page).getByText("2 days used").first()).toBeVisible();
    // Another Member sees names only on the calendar.
    await switchViewer(page, /^Nadia Karim/);
    await main(page).getByRole("tab", { name: "Team calendar" }).click();
    await expect(main(page).getByRole("list", { name: "Off on Sun 6 Dec 2026" })).not.toContainText("Casual");
    await expect(main(page).getByRole("list", { name: "Off on Sun 6 Dec 2026" })).toContainText("Misbah Khan");
  });

  test("declining needs a note", async ({ page }) => {
    await page.goto("/leave/?tab=requests");
    const waiting = main(page).getByRole("table", { name: "Leave requests waiting for a decision" });
    const row = waiting.getByRole("row").filter({ hasText: "Nadia Karim" });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Decline Nadia Karim's request" }).click();

    const dialog = page.getByRole("dialog", { name: "Decline Nadia Karim's request?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Decline request" }).click();
    await expect(dialog.getByLabel("Reason")).toHaveAttribute("aria-invalid", "true");
    await expect(dialog).toBeVisible();

    await dialog.getByLabel("Reason").fill("The release is that week");
    await dialog.getByRole("button", { name: "Decline request" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Leave declined")).toBeVisible();
    await expect(waiting.getByRole("row").filter({ hasText: "Nadia Karim" })).toHaveCount(0);
    const decided = main(page).getByRole("table", { name: "Decided leave requests" });
    const declined = decided.getByRole("row").filter({ hasText: "Nadia Karim" }).first();
    await expect(declined).toContainText("Declined");
    await expect(declined).toContainText("The release is that week");
  });

  test("a Member withdraws a pending request and Undo asks again", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/leave/");
    await askForTwoDays(page);

    const mine = main(page).getByRole("table", { name: "My leave requests" });
    const row = mine.getByRole("row").filter({ hasText: "Sun 6 Dec 2026" });
    await expect(row).toContainText("Pending");
    await row.getByRole("button", { name: /^Withdraw request/ }).click();
    await expect(page.getByText("Leave request withdrawn")).toBeVisible();
    await expect(mine.getByRole("row").filter({ hasText: "Sun 6 Dec 2026" }).first()).toContainText("Withdrawn");

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(mine.getByRole("row").filter({ hasText: "Sun 6 Dec 2026", hasNotText: "Withdrawn" })).toContainText("Pending");
  });

  test("a Member does not see Requests or Settings @phone", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/leave/?tab=settings");
    await expect(page.getByRole("heading", { level: 1, name: "Leave" })).toBeVisible();
    const tabs = main(page).getByRole("tablist", { name: "Leave" });
    await expect(tabs.getByRole("tab", { name: /^My leave/ })).toBeVisible();
    await expect(tabs.getByRole("tab", { name: "Team calendar" })).toBeVisible();
    await expect(tabs.getByRole("tab", { name: /^Requests/ })).toHaveCount(0);
    await expect(tabs.getByRole("tab", { name: "Settings" })).toHaveCount(0);
    // A link to a Superadmin tab falls back to My leave.
    await expect(tabs.getByRole("tab", { name: /^My leave/ })).toHaveAttribute("aria-selected", "true");
    await expect(main(page).getByRole("button", { name: "Record leave" })).toHaveCount(0);
  });

  test("a Superadmin adds a holiday and removes it with Undo", async ({ page }) => {
    await page.goto("/leave/?tab=settings");
    await expect(main(page).getByRole("table", { name: "Leave types" })).toContainText("Maternity");
    await main(page).getByRole("button", { name: "Holidays" }).click();
    await main(page).getByRole("button", { name: "Add holiday" }).first().click();
    const form = page.getByRole("dialog", { name: "Add holiday" });
    await form.getByRole("button", { name: "Add holiday" }).click();
    await expect(form.getByLabel("Name")).toHaveAttribute("aria-invalid", "true");
    await form.getByLabel("Name").fill("Founders Day");
    await form.getByRole("button", { name: "Add holiday" }).click();
    await expect(form).toBeHidden();
    const table = main(page).getByRole("table", { name: /^Company holidays/ });
    await expect(table).toContainText("Founders Day");
    await table.getByRole("button", { name: "Remove Founders Day" }).click();
    await expect(table).not.toContainText("Founders Day");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(table).toContainText("Founders Day");
  });
});
