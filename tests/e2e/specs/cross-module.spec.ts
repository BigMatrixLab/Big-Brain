import { expect, main, setMock, people, test } from "../fixtures";

// Phase 3A of docs/01-product/connected-plan.md: warnings before saving, and one approvals inbox on Home.
// The Leave and Home mocks run on Wed 18 Nov 2026 and the Projects mock seeds relative to the real clock, so the
// clock is pinned to that day. Tahmina has approved leave 17 to 19 Nov; Monsoon card MON-12 is due that Wednesday
// and assigned to Nadia; Nadia has a pending leave request for 23 to 24 Nov; five expense requests are pending.
const NOW = "2026-11-18T05:00:00Z";

test.describe("Cross-module actions", () => {
  test("the card form warns that an assignee is on leave on the due day, and still saves", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto("/projects/board/?id=prj_monsoon&card=MON-12");
    const sheet = page.getByRole("dialog", { name: "Card MON-12" });
    await expect(sheet.getByRole("group", { name: "Assignees" })).toContainText("Nadia Karim");
    // Nobody on the card is off, so there is no note yet.
    await expect(sheet.getByRole("heading", { name: "Check before you save" })).toHaveCount(0);

    await sheet.getByRole("button", { name: "Change assignees" }).click();
    await page.getByRole("menuitemcheckbox", { name: /Tahmina Akter/ }).click();
    await page.keyboard.press("Escape");

    // The warning names the person and the day, in Dhaka time; Nadia gets no line.
    const note = sheet.getByRole("region", { name: "Check before you save" });
    await expect(note).toBeVisible();
    await expect(note).toContainText("Tahmina Akter is on leave on Wed 18 Nov 2026.");
    await expect(note).not.toContainText("Nadia Karim");
    // It is a warning only: the assignment was saved.
    await expect(sheet.getByRole("group", { name: "Assignees" })).toContainText("Tahmina Akter");

    // Taking her off clears the note.
    await sheet.getByRole("button", { name: "Change assignees" }).click();
    await page.getByRole("menuitemcheckbox", { name: /Tahmina Akter/ }).click();
    await page.keyboard.press("Escape");
    await expect(sheet.getByRole("heading", { name: "Check before you save" })).toHaveCount(0);
  });

  test("a Superadmin approves a leave request from Home and the row leaves the inbox", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/");
    const inbox = main(page).getByRole("region", { name: "Approvals" });
    await expect(inbox).toContainText("6 waiting");

    const list = inbox.getByRole("list", { name: "Approvals waiting" });
    // Every row says what it is in a word as well as an icon.
    await expect(list.getByRole("listitem", { name: /^Expense request/ }).first()).toContainText("Expense");
    const leave = list.getByRole("listitem", { name: "Leave request from Nadia Karim" });
    await expect(leave).toContainText("Leave");
    await expect(leave).toContainText("Mon 23 Nov to Tue 24 Nov, 2 days");

    await leave.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByText("Leave approved")).toBeVisible();
    await expect(list.getByRole("listitem", { name: "Leave request from Nadia Karim" })).toHaveCount(0);
    await expect(inbox).toContainText("5 waiting");
  });
});
