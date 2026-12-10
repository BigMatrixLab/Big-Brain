import { describe, expect, it } from "vitest";
import { parseChatSearch } from "./chat-search-query";

describe("parseChatSearch", () => {
  it("leaves plain text alone", () => {
    expect(parseChatSearch("invoice march")).toMatchObject({ text: "invoice march", filtered: false });
  });

  it("reads filters anywhere in the query", () => {
    const f = parseChatSearch("from:@Rafi invoice in:#scriptor has:file has:link is:urgent");
    expect(f).toMatchObject({ text: "invoice", from: ["rafi"], channels: ["scriptor"], has: ["file", "link"], urgent: true, filtered: true });
  });

  it("reads Dhaka days: before is earlier than the day, after is later than it", () => {
    const f = parseChatSearch("before:2026-11-20 after:2026-11-01");
    expect(f.beforeMs).toBe(Date.parse("2026-11-19T18:00:00.000Z"));
    expect(f.afterMs).toBe(Date.parse("2026-11-01T18:00:00.000Z"));
  });

  it("keeps what it does not understand as text", () => {
    expect(parseChatSearch("has:pizza before:soon from:").text).toBe("has:pizza before:soon from:");
    expect(parseChatSearch("has:pizza").filtered).toBe(false);
  });
});
