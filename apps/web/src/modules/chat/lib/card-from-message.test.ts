import { describe, expect, it } from "vitest";
import { CARD_TITLE_MAX, cardDescriptionFromMessage, cardTitleFromMessage } from "./card-from-message";

describe("cardTitleFromMessage", () => {
  it("uses the first non-empty line, on one line", () => {
    expect(cardTitleFromMessage("Export hangs on big files\nSteps: open the dialog")).toBe("Export hangs on big files");
    expect(cardTitleFromMessage("\n\n  Fix   the   login timeout  \nmore")).toBe("Fix the login timeout");
    expect(cardTitleFromMessage("one\r\ntwo")).toBe("one");
  });

  it("keeps a title of exactly 120 characters and cuts a longer one to 120 with dots", () => {
    const exact = "a".repeat(CARD_TITLE_MAX);
    expect(cardTitleFromMessage(exact)).toBe(exact);
    const cut = cardTitleFromMessage("word ".repeat(60));
    expect(cut.length).toBeLessThanOrEqual(CARD_TITLE_MAX);
    expect(cut.endsWith("...")).toBe(true);
  });

  it("is empty for a message with no text", () => {
    expect(cardTitleFromMessage("")).toBe("");
    expect(cardTitleFromMessage(" \n \n")).toBe("");
  });
});

describe("cardDescriptionFromMessage", () => {
  it("is the message text and a link back to it", () => {
    expect(cardDescriptionFromMessage("Export hangs\nafter 30 s ", "https://x.test/chat/?c=ch_a&m=ch_a.1")).toBe(
      "Export hangs\nafter 30 s\n\nFrom a chat message: https://x.test/chat/?c=ch_a&m=ch_a.1",
    );
  });

  it("is only the link when there is no text, and stays under the 10,000 character limit", () => {
    expect(cardDescriptionFromMessage("  ", "/chat/?c=a")).toBe("From a chat message: /chat/?c=a");
    expect(cardDescriptionFromMessage("x".repeat(20_000), "/chat/?c=a&m=b").length).toBeLessThan(10_000);
  });
});
