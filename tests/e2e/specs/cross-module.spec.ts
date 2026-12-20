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
    await expect(sheet).toContainText("Nadia Karim");
    // Nobody on the card is off, so there is no note yet.
    await expect(sheet.getByRole("heading", { name: "Check before you save" })).toHaveCount(0);

    // Edit card opens the form; adding Tahmina warns there, before saving.
    await sheet.getByRole("button", { name: "Edit card" }).click();
    const form = page.getByRole("dialog", { name: "Edit MON-12" });
    await form.getByRole("button", { name: "Change" }).first().click();
    await page.getByRole("menuitemcheckbox", { name: /Tahmina Akter/ }).click();
    await page.keyboard.press("Escape");

    // The warning names the person and the day, in Dhaka time; Nadia gets no line.
    const note = form.getByRole("region", { name: "Check before you save" });
    await expect(note).toBeVisible();
    await expect(note).toContainText("Tahmina Akter is on leave on Wed 18 Nov 2026.");
    await expect(note).not.toContainText("Nadia Karim");
    // It is a warning only: the card still saves, and the sheet shows her (and warns too).
    await form.getByRole("button", { name: "Save card" }).click();
    await expect(form).toBeHidden();
    await expect(sheet).toContainText("Tahmina Akter");
    await expect(sheet.getByRole("region", { name: "Check before you save" })).toBeVisible();

    // Taking her off clears the note.
    await sheet.getByRole("button", { name: "Edit card" }).click();
    await form.getByRole("button", { name: "Remove Tahmina Akter" }).click();
    await expect(form.getByRole("heading", { name: "Check before you save" })).toHaveCount(0);
    await form.getByRole("button", { name: "Save card" }).click();
    await expect(form).toBeHidden();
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

  test("create a card from a chat message, and the card links back to it", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/chat/?c=ch_scriptor");
    const conversation = main(page).getByRole("region", { name: "scriptor", exact: true });
    const composer = conversation.getByRole("textbox", { name: "Message #scriptor" });
    await composer.fill("Export dialog crashes on empty files");
    await composer.press("Shift+Enter");
    await composer.pressSequentially("Steps: open the export dialog with no rows.");
    await composer.press("Enter");

    const log = conversation.getByRole("log", { name: "Messages in #scriptor" });
    const message = log.getByRole("article").filter({ hasText: "Export dialog crashes on empty files" });
    await expect(message).toBeVisible();
    await message.hover();
    await message.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Create card" }).click();

    // The form is filled from the message: the first line as the title, the whole text and a link back as the description.
    const dialog = page.getByRole("dialog", { name: "Create card from message" });
    await expect(dialog.getByRole("textbox", { name: "Title" })).toHaveValue("Export dialog crashes on empty files");
    const description = dialog.getByRole("textbox", { name: "Description" });
    await expect(description).toHaveValue(/Steps: open the export dialog with no rows\./);
    await expect(description).toHaveValue(/From a chat message: .*\/chat\/\?c=ch_scriptor&m=/);
    await dialog.getByRole("button", { name: "Create card" }).click();
    await expect(dialog).toBeHidden();

    // The toast names the card and opens it.
    const toast = page.getByText(/^Card SCR-\d+ created$/);
    await expect(toast).toBeVisible();
    await page.getByRole("button", { name: "Open card" }).click();
    await expect(page).toHaveURL(/\/projects\/board\/\?id=prj_scriptor&card=SCR-\d+/);
    const sheet = page.getByRole("dialog", { name: /^Card SCR-\d+$/ });
    await expect(sheet.getByRole("heading", { name: "Export dialog crashes on empty files" })).toBeVisible();
    const source = sheet.getByRole("link", { name: "From a message in #scriptor" });
    await expect(source).toHaveAttribute("href", /\/chat\/\?c=ch_scriptor&m=/);
    await source.click();
    await expect(page).toHaveURL(/\/chat\/\?c=ch_scriptor/);
  });

  test("a channel with no project has no Create card, and a project channel menu offers Schedule a meeting", async ({ page }) => {
    await setMock(page, { viewerId: people.farhan });
    await page.goto("/chat/?c=ch_general");
    const general = main(page).getByRole("region", { name: "general", exact: true });
    const first = general.getByRole("log").getByRole("article").first();
    await first.hover();
    await first.getByRole("button", { name: "More actions" }).click();
    await expect(page.getByRole("menuitem", { name: "Reply in thread" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Create card" })).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.goto("/chat/?c=ch_scriptor");
    const scriptor = main(page).getByRole("region", { name: "scriptor", exact: true });
    await scriptor.getByRole("button", { name: "Conversation options" }).click();
    await page.getByRole("menuitem", { name: /Schedule a meeting/ }).click();
    // The meeting form opens with Scriptor and its members (not Farhan, the organiser) already chosen.
    const sheet = page.getByRole("dialog", { name: /meeting/i });
    await expect(sheet.getByRole("combobox", { name: /Project/ })).toContainText("Scriptor");
    await expect(sheet).toContainText("Misbah Khan");
    await expect(sheet).not.toContainText("Farhan Mahmud, organiser");
  });

  test("Discuss on a card posts it to the project channel and opens that message", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/projects/board/?id=prj_scriptor&card=SCR-45");
    const sheet = page.getByRole("dialog", { name: "Card SCR-45" });
    await expect(sheet.getByRole("heading", { name: "Mentioned in chat" })).toBeVisible();
    await expect(sheet.getByText("No chat messages mention SCR-45 yet.")).toBeVisible();

    await sheet.getByRole("button", { name: "Discuss" }).click();
    await expect(page).toHaveURL(/\/chat\/\?c=ch_scriptor&m=/);
    const log = main(page).getByRole("log", { name: "Messages in #scriptor" });
    const posted = log.getByRole("article").filter({ hasText: "SCR-45" }).last();
    await expect(posted).toContainText("Misbah Khan");
    await expect(posted).toContainText("/projects/board/?id=prj_scriptor&card=SCR-45");

    // Back on the card, the message is listed under "Mentioned in chat".
    await page.goBack();
    const again = page.getByRole("dialog", { name: "Card SCR-45" });
    const mentions = again.getByRole("region", { name: "Mentioned in chat" });
    await expect(mentions.getByRole("link").first()).toContainText("SCR-45");
    await expect(mentions).toContainText("Misbah Khan");
  });

  test("make a card from a meeting action item, then make cards from all the rest", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/meetings/view/?id=mtg_scr_review_1112");
    const items = main(page).getByRole("list", { name: "Action items" });
    await expect(items.getByRole("listitem")).toHaveCount(3);
    // Nothing has a card yet, so every item offers one, and so does the list as a whole.
    await expect(items.getByRole("button", { name: /^Make a card from/ })).toHaveCount(3);
    await expect(main(page).getByRole("button", { name: "Make cards from all" })).toBeVisible();

    await items.getByRole("button", { name: 'Make a card from "Fix table page breaks in PDF export"' }).click();
    await expect(page.getByText(/^Card SCR-\d+ added to the board$/)).toBeVisible();
    const first = items.getByRole("listitem").filter({ hasText: "Fix table page breaks in PDF export" });
    const link = first.getByRole("link", { name: /^Open card SCR-\d+$/ });
    await expect(link).toHaveAttribute("href", /\/projects\/board\/\?id=prj_scriptor&card=SCR-\d+/);
    await expect(first.getByRole("button", { name: /Make a card/ })).toHaveCount(0);
    await expect(items.getByRole("button", { name: /^Make a card from/ })).toHaveCount(2);

    await main(page).getByRole("button", { name: "Make cards from all" }).click();
    await expect(page.getByText("2 cards added to the board")).toBeVisible();
    await expect(items.getByRole("link", { name: /^Open card SCR-\d+$/ })).toHaveCount(3);
    await expect(items.getByRole("button", { name: /Make a card/ })).toHaveCount(0);
    await expect(main(page).getByRole("button", { name: "Make cards from all" })).toHaveCount(0);

    // The toast opens the board, and the card made first is on it.
    await page.getByRole("button", { name: "Open board" }).last().click();
    await expect(page).toHaveURL(/\/projects\/board\/\?id=prj_scriptor/);
    await expect(page.getByText("Fix table page breaks in PDF export").first()).toBeVisible();
  });

  test("a meeting with no project offers no way to make a card", async ({ page }) => {
    await setMock(page, { viewerId: people.farhan });
    await page.goto("/meetings/view/?id=mtg_townhall");
    await main(page).getByRole("textbox", { name: "New action item" }).fill("Share the new holiday list");
    await main(page).getByRole("button", { name: "Add action item" }).click();
    await expect(main(page).getByRole("list", { name: "Action items" })).toContainText("Share the new holiday list");
    await expect(main(page).getByRole("button", { name: /Make a card/ })).toHaveCount(0);
    await expect(main(page).getByRole("button", { name: "Make cards from all" })).toHaveCount(0);
  });
});
