import type { Locator } from "@playwright/test";
import { expect, main, people, setMock, test } from "../fixtures";

test.describe("Chat", () => {
  test("send a message, react to it and reply in a thread @phone", async ({ page, isMobile }) => {
    // Hover shows a message's action bar; on a touch screen a tap does.
    const reveal = (message: Locator) => (isMobile ? message.tap({ position: { x: 40, y: 12 } }) : message.hover());
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/chat/?c=ch_scriptor");

    const conversation = main(page).getByRole("region", { name: "scriptor", exact: true });
    const log = conversation.getByRole("log", { name: "Messages in #scriptor" });
    await expect(log).toBeVisible();

    // Send with Enter.
    const composer = conversation.getByRole("textbox", { name: "Message #scriptor" });
    await expect(conversation.getByRole("button", { name: "Send" })).toBeDisabled();
    await composer.fill("Export checked on Safari and Firefox, both fine.");
    await composer.press("Enter");

    const mine = log.getByRole("article").filter({ hasText: "Export checked on Safari and Firefox, both fine." });
    await expect(mine).toBeVisible();
    await expect(mine).toContainText("Misbah Khan");
    await expect(composer).toHaveValue("");

    // React from the message's action bar (shown on hover and focus).
    await reveal(mine);
    await mine.getByRole("button", { name: "Add reaction" }).click();
    const picker = page.getByRole("dialog", { name: /reaction|emoji/i });
    await expect(picker).toBeVisible();
    await picker.getByRole("button", { name: "thumbs up" }).click();
    await expect(picker).toBeHidden();
    const reaction = mine.getByRole("button", { name: /👍 1 reaction/ });
    await expect(reaction).toBeVisible();
    await expect(reaction).toHaveAttribute("aria-pressed", "true");

    // Reply in a thread.
    await reveal(mine);
    await mine.getByRole("button", { name: "Reply in thread" }).click();
    const thread = page.getByRole("complementary", { name: "Thread" });
    await expect(thread).toBeVisible();
    await expect(thread.getByText("No replies yet")).toBeVisible();
    const reply = thread.getByRole("textbox", { name: "Reply in thread" });
    // Wide screens focus the reply box; phones wait for a tap so the keyboard does not cover the thread.
    if (!isMobile) await expect(reply).toBeFocused();
    await reply.fill("Edge is fine too.");
    await reply.press("Enter");

    const threadLog = thread.getByRole("log", { name: "Thread in #scriptor" });
    await expect(threadLog.getByRole("article").filter({ hasText: "Edge is fine too." })).toBeVisible();
    await expect(thread.getByText("1 reply", { exact: true })).toBeVisible();

    // Close the thread: Escape on wide screens, Back on phones, where the thread fills the screen.
    if (isMobile) await thread.getByRole("button", { name: "Back to #scriptor" }).click();
    else await page.keyboard.press("Escape");
    await expect(thread).toBeHidden();
    // The channel message now links to its thread.
    await expect(mine.getByRole("button", { name: /1 reply/ })).toBeVisible();
  });
});
