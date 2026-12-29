import { describe, expect, it } from "vitest";
import type { ChatMessageRecord } from "@big-brain/types";
import { csvCell, exportFileName, orderForExport, toCsv, toJson, toRow, toText } from "./channel-export";

const msg = (over: Partial<ChatMessageRecord>) =>
  ({
    id: "m1", channelId: "c", threadRootId: null, kind: "message", author: { name: "Nadia" }, text: "hello", attachments: [], media: null,
    reactions: [], createdAt: "2026-12-01T04:00:00.000Z", editedAt: null, deletedAt: null, secretTo: null, urgent: false, ...over,
  }) as unknown as ChatMessageRecord;

describe("channel export", () => {
  it("orders oldest first with replies after their root, each once", () => {
    const a = msg({ id: "a", createdAt: "2026-12-01T01:00:00.000Z" });
    const b = msg({ id: "b", createdAt: "2026-12-01T02:00:00.000Z" });
    const r = msg({ id: "r", threadRootId: "a", createdAt: "2026-12-01T03:00:00.000Z" });
    expect(orderForExport([b, a], new Map([["a", [r, r]]])).map((m) => m.id)).toEqual(["a", "r", "b"]);
  });
  it("keeps no text of a deleted message and notes files, media and flags", () => {
    expect(toRow(msg({ deletedAt: "2026-12-02T00:00:00.000Z", text: "secret words" })).text).toBe("");
    const row = toRow(msg({ attachments: [{ id: "f", name: "a.pdf", sizeBytes: 1, mimeType: "application/pdf" }], media: { kind: "gif", title: "wave" }, urgent: true, secretTo: ["u"] }));
    expect(row).toMatchObject({ text: "hello [GIF: wave]", attachments: ["a.pdf"], urgent: true, secret: true });
  });
  it("writes text with a header and a reply marker", () => {
    const out = toText("#scriptor", [toRow(msg({})), toRow(msg({ id: "r", threadRootId: "m1", text: "yes" }))]);
    expect(out).toContain("#scriptor\nExported messages: 2");
    expect(out).toMatch(/Nadia: hello/);
    expect(out).toMatch(/ {4}Reply \[.*\] Nadia: yes/);
  });
  it("escapes csv and defuses formulas", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(toCsv([toRow(msg({ text: "a\nb" }))])).toContain('"a\nb"');
    expect(toCsv([]).split("\r\n")[0]).toBe("\uFEFFid,sent_at,author,text,attachments,reactions,in_thread_of,reply_to,edited,deleted,urgent,secret");
  });
  it("writes json and a safe file name", () => {
    expect(JSON.parse(toJson("#x", [toRow(msg({}))])).messages[0].author).toBe("Nadia");
    expect(exportFileName("#Lab / Hiring!", "csv", "2026-12-10")).toBe("lab-hiring-2026-12-10.csv");
  });
});
