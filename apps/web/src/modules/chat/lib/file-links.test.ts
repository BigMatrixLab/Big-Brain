import { describe, expect, it } from "vitest";
import type { ChatMessageRecord } from "@big-brain/types";
import { documentEntries, imageEntries, linkEntries, linksIn } from "./file-links";

const msg = (over: Partial<ChatMessageRecord>) =>
  ({ id: "m1", text: "", attachments: [], author: { name: "Nadia" }, createdAt: "2026-12-01T00:00:00.000Z", ...over }) as unknown as ChatMessageRecord;

describe("file gallery helpers", () => {
  it("finds each link once and drops trailing punctuation", () => {
    expect(linksIn("see https://a.com/x, and https://a.com/x. also http://b.org/p?q=1!")).toEqual(["https://a.com/x", "http://b.org/p?q=1"]);
    expect(linksIn("no links")).toEqual([]);
  });
  it("splits pictures from documents", () => {
    const m = msg({ attachments: [{ id: "f1", name: "a.png", sizeBytes: 1, mimeType: "image/png" }, { id: "f2", name: "b.pdf", sizeBytes: 1, mimeType: "application/pdf" }] });
    expect(imageEntries([m]).map((e) => e.item.id)).toEqual(["f1"]);
    expect(documentEntries([m]).map((e) => e.item.id)).toEqual(["f2"]);
    expect(documentEntries([m])[0]?.authorName).toBe("Nadia");
  });
  it("labels a link with its host", () => {
    expect(linkEntries([msg({ text: "https://www.example.com/a" })])[0]?.item.host).toBe("example.com");
  });
});
