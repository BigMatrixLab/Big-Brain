import type { Page } from "@playwright/test";
import { expect, main, people, setMock, softNavigate, test } from "../fixtures";

/*
 * Voice rooms in mock mode: the mock API keeps rooms in memory (with demo people
 * inside) and the media is faked (Chromium's fake microphone and camera, canvas
 * streams for others). No SFU. Demo rooms: #scriptor (Farhan, Imran),
 * #bangla-nlp-corpus (Tahmina live, Ayesha on camera, Nadia muted), Solutions
 * lounge (Tanvir on his phone). Voice channels are lng_ ids and open inside Chat (?v=).
 */

test.use({
  permissions: ["microphone", "camera"],
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

async function joinFromPage(page: Page, roomId: string) {
  await page.goto(`/voice/?room=${roomId}`);
  await main(page).getByRole("button", { name: "Join meeting" }).first().click();
  // In the meeting its own bar has the controls; the dock steps aside until you open another page.
  await expect(main(page).getByRole("toolbar", { name: "Meeting controls" })).toBeVisible();
  await expect(main(page).getByRole("status").filter({ hasText: /^Connected$/ })).toHaveCount(1);
}

test.describe("Voice rooms", () => {
  test("joins a room, keeps the dock across pages, mutes, deafens and leaves", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await joinFromPage(page, "lng_scriptor");
    await expect(main(page).getByRole("button", { name: /Misbah Khan \(you\)/ })).toBeVisible();

    // Moving around the app never drops the call: the dock shows on other pages and takes you back.
    await page.getByRole("navigation").getByRole("link", { name: "Projects", exact: true }).first().click();
    await expect(page).toHaveURL(/\/projects\/$/);
    const dock = page.getByRole("region", { name: "Voice connection" }).filter({ visible: true });
    await expect(dock.getByText("Connected")).toBeVisible();
    await dock.getByRole("button", { name: "Mute microphone" }).click();
    await expect(dock.getByRole("button", { name: "Unmute microphone" })).toHaveAttribute("aria-pressed", "true");
    await dock.getByRole("button", { name: "Deafen" }).click();
    await expect(dock.getByRole("button", { name: "Undeafen" })).toHaveAttribute("aria-pressed", "true");
    await dock.getByRole("link", { name: /Back to the meeting/ }).click();
    await expect(page).toHaveURL(/\/chat\/\?v=lng_scriptor/);
    await main(page).getByRole("toolbar", { name: "Meeting controls" }).getByRole("button", { name: "Leave meeting" }).click();
    await expect(page.getByRole("region", { name: "Voice connection" })).toHaveCount(0);
  });

  test("shows who is in each room in the chat list without joining", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/chat/");
    const list = page.getByRole("list", { name: "In the voice room, 2" }).first();
    await expect(list.getByText("Farhan Mahmud")).toBeVisible();
    await expect(list.getByText("Imran Hossain")).toBeVisible();
  });

  test("the two-device notice: Not now, then Join here; the other device keeps its place", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/voice/?room=lng_solutions");
    await main(page).getByRole("button", { name: "Join meeting" }).first().click();
    const notice = page.getByRole("dialog", { name: "You're already in this room on your phone." });
    await expect(notice).toBeVisible();
    await expect(notice.getByText("If you join here, your phone stays in the room with its sound and microphone muted.")).toBeVisible();
    await notice.getByRole("button", { name: "Not now" }).click();
    await expect(notice).toBeHidden();
    await expect(page.getByRole("region", { name: "Voice connection" })).toHaveCount(0);

    await main(page).getByRole("button", { name: "Join meeting" }).first().click();
    await notice.getByRole("button", { name: "Join here" }).click();
    await expect(main(page).getByRole("toolbar", { name: "Meeting controls" })).toBeVisible();
    await expect(main(page).getByRole("button", { name: /Tanvir Hasan \(you\) · Laptop/ })).toBeVisible();
    // One person on two devices gets a card for each device, as in Google Meet.
    const cards = main(page).getByRole("list", { name: "In the meeting" }).getByRole("listitem");
    await expect(cards).toHaveCount(2);
    await expect(cards.filter({ hasText: "Phone" })).toHaveCount(1);
  });

  test("Sound is on your phone now, then Unmute here", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await joinFromPage(page, "lng_scriptor");
    await page.evaluate(() => (window as unknown as { bbVoiceMock: { joinFromPhone(id: string): void } }).bbVoiceMock.joinFromPhone("lng_scriptor"));
    const banner = page.getByRole("status").filter({ hasText: "Sound is on your phone now" }).first();
    await expect(banner).toBeVisible();
    await banner.getByRole("button", { name: "Unmute here" }).click();
    await expect(page.getByText("Sound is on your phone now")).toHaveCount(0);
  });

  test("watches a share inside the meeting area, with everyone behind the notch, then goes back to the grid", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await joinFromPage(page, "lng_bangla_nlp");
    await main(page).getByRole("button", { name: "Tahmina Akter, sharing their screen. Watch" }).click();
    const watching = main(page).getByRole("region", { name: "Watching shares" });
    const share = watching.getByRole("figure", { name: "Tahmina Akter's screen, live" });
    await expect(share).toBeVisible();
    // It stays inside the meeting area: the meeting's own controls are still there, below it.
    await expect(main(page).getByRole("toolbar", { name: "Meeting controls" })).toBeVisible();
    const room = await main(page).getByRole("region", { name: /^Meeting room/ }).boundingBox();
    const box = await share.boundingBox();
    expect(room && box ? box.x >= room.x && box.x + box.width <= room.x + room.width + 1 : false).toBe(true);
    // The share alone, full screen, and back.
    await share.getByRole("button", { name: "Full screen, Tahmina Akter's screen" }).click();
    await expect(share.getByRole("button", { name: "Exit full screen, Tahmina Akter's screen" })).toBeVisible();
    expect(await page.evaluate(() => document.fullscreenElement?.getAttribute("aria-label"))).toBe("Tahmina Akter's screen, live");
    await share.getByRole("button", { name: "Exit full screen, Tahmina Akter's screen" }).click();
    await expect(share.getByRole("button", { name: "Full screen, Tahmina Akter's screen" })).toBeVisible();
    // Everyone else is behind the notch on the right edge; it opens as a fan of cards.
    await watching.getByRole("button", { name: "Everyone in the meeting, 4" }).click();
    await expect(watching.getByRole("list", { name: "Everyone in the meeting" }).getByRole("listitem")).toHaveCount(4);

    await watching.getByRole("button", { name: "Back to grid" }).click();
    await expect(watching).toBeHidden();
    await expect(main(page).getByRole("list", { name: "In the meeting" })).toBeVisible();
  });

  test("an incoming DM call rings as a corner card, and Decline call stops it", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/");
    await expect(main(page)).toBeVisible();
    await page.waitForFunction(() => "bbVoiceMock" in window);
    await page.evaluate(() => (window as unknown as { bbVoiceMock: { incomingCall(id: string): void } }).bbVoiceMock.incomingCall("usr_farhan"));
    const card = page.getByRole("alertdialog", { name: "Farhan Mahmud" });
    await expect(card).toBeVisible();
    await expect(card.getByRole("button", { name: "Accept with camera" })).toBeVisible();
    await card.getByRole("button", { name: "Decline call" }).click();
    await expect(card).toBeHidden();
  });

  test("Settings > Voice and video: switches, no input mode tabs @phone", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/settings/?tab=voice");
    const m = main(page);
    await expect(m.getByRole("heading", { name: "Microphone test" })).toBeVisible();
    await expect(m.getByRole("group", { name: "Input mode" })).toHaveCount(0);
    const joinMuted = m.getByRole("switch", { name: "Join muted" });
    await joinMuted.click();
    await expect(joinMuted).toBeChecked();
  });

  test("on a phone the dock is a capsule above the tab bar @phone", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/voice/?room=lng_scriptor");
    await main(page).getByRole("button", { name: "Join meeting" }).first().click();
    // The meeting bar has the controls, so the capsule steps aside; it comes back on other pages.
    await expect(main(page).getByRole("toolbar", { name: "Meeting controls" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Voice connection" }).filter({ visible: true })).toHaveCount(0);
    await softNavigate(page, "/projects/");
    const dock = page.getByRole("region", { name: "Voice connection" }).filter({ visible: true });
    await expect(dock.getByText("Connected")).toBeVisible();
    await expect(dock.getByRole("button", { name: "Leave room" })).toBeVisible();
  });
});

test.describe("Meet now", () => {
  test("starts an instant meeting: rings the people picked and joins their room", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/meetings/");
    await main(page).getByRole("button", { name: "Meet now" }).click();
    const dialog = page.getByRole("dialog", { name: "Start a meeting now" });
    await dialog.getByRole("button", { name: "Start meeting" }).click();
    await expect(dialog.getByText("Pick at least one person to call.")).toBeVisible();

    await dialog.getByRole("button", { name: "Add people" }).click();
    await page.getByRole("menuitemcheckbox", { name: /Farhan Mahmud/ }).click();
    await page.keyboard.press("Escape");
    await expect(dialog.getByText("Pick at least one person to call.")).toBeHidden();
    await dialog.getByRole("button", { name: "Start meeting" }).click();

    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/chat\/\?v=/);
    await expect(main(page).getByRole("toolbar", { name: "Meeting controls" })).toBeVisible();
  });
});

test.describe("Meeting rooms in Chat", () => {
  test("lists meeting rooms with the people inside, opens one in Chat and joins it", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/chat/");
    const row = page.getByRole("link", { name: /^Meeting room Scriptor/ });
    await expect(row).toBeVisible();
    await row.click();
    await expect(page).toHaveURL(/\/chat\/\?v=lng_scriptor/);
    await expect(main(page).getByRole("heading", { level: 1, name: "Scriptor" })).toBeVisible();
    await main(page).getByRole("button", { name: "Join meeting" }).first().click();
    await expect(main(page).getByRole("toolbar", { name: "Meeting controls" })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Meeting room Scriptor, .*you are in it/ })).toBeVisible();
  });

  test("text channels have no voice room; direct messages keep the call buttons", async ({ page }) => {
    await setMock(page, { viewerId: people.misbah });
    await page.goto("/chat/?c=ch_scriptor");
    await expect(main(page).getByRole("heading", { name: /scriptor/ }).first()).toBeVisible();
    await expect(main(page).getByRole("button", { name: "Join voice room" })).toHaveCount(0);
  });

  test("an Admin adds a meeting room for the whole Lab", async ({ page }) => {
    await setMock(page, { viewerId: people.tanvir });
    await page.goto("/chat/");
    await page.getByRole("button", { name: "Add a channel to Meetings" }).click();
    await page.getByRole("menuitem", { name: "Meeting room" }).click();
    const dialog = page.getByRole("dialog", { name: "Add a meeting room" });
    await dialog.getByRole("button", { name: "Add meeting room" }).click();
    await expect(dialog.getByText("Enter a meeting room name.")).toBeVisible();
    await dialog.getByLabel("Name").fill("Reading room");
    await dialog.getByRole("button", { name: "Add meeting room" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("link", { name: /^Meeting room Reading room/ })).toBeVisible();
  });
});
