import { describe, expect, it } from "vitest";
import type { ChatMessageRecord, ChatPerson } from "@big-brain/types";
import { toViewMessage } from "./chat-view";
import { placeReceipts, withRead, withoutSentOnceSeen } from "./read-receipts";

const person = (id: string) => ({ id, name: id }) as ChatPerson;
const people = ["me", "ana", "bo", "cy"].map(person);
const at = (minute: number) => new Date(Date.UTC(2026, 10, 18, 4, minute)).toISOString();
const message = (id: string, minute: number, author: string | null, extra: Partial<ChatMessageRecord> = {}) =>
  toViewMessage(
    {
      id, kind: "message", author: author ? person(author) : null, text: id, mentions: [], mentionsEveryone: false, attachments: [], media: null,
      reactions: [], replyTo: null, createdAt: at(minute), deletedAt: null, secretTo: null, ...extra,
    } as unknown as ChatMessageRecord,
    "me",
  );
const placed = (views: ReturnType<typeof message>[], reads: { personId: string; at: string }[]) =>
  Object.fromEntries(
    [...placeReceipts(views, reads, people)].map(([id, r]) => [id, [...r.seen.map((p) => p.id), ...r.outside.map((p) => `${p.id} (outside)`)]]),
  );

describe("placeReceipts", () => {
  const log = [message("m1", 1, "me"), message("m2", 2, "ana"), message("m3", 3, "me")];

  it("puts each person under the last message they have read, together when it is the same one", () => {
    expect(placed(log, [{ personId: "ana", at: at(5) }, { personId: "bo", at: at(4) }, { personId: "cy", at: at(1) }])).toEqual({ m1: ["cy"], m3: ["bo", "ana"] });
  });

  it("shows nobody under their own message, before the first one, or who is not in the conversation", () => {
    expect(placed(log, [{ personId: "ana", at: at(2) }, { personId: "bo", at: at(0) }, { personId: "gone", at: at(9) }])).toEqual({});
  });

  it("skips activity lines and deleted messages", () => {
    const more = [...log, message("s4", 4, null, { kind: "system" }), message("m5", 5, "me", { deletedAt: at(6) })];
    expect(placed(more, [{ personId: "bo", at: at(9) }])).toEqual({ m3: ["bo"] });
  });

  it("moves people past a secret message they cannot see, apart from those who read it", () => {
    const more = [...log, message("m4", 4, "me", { secretTo: ["me", "ana"] })];
    const reads = [{ personId: "ana", at: at(9) }, { personId: "bo", at: at(9) }];
    expect(placed(more, reads)).toEqual({ m4: ["ana", "bo (outside)"] });
    // A later message they have not read leaves them there; reading it moves everyone on.
    const later = [...more, message("m5", 7, "me")];
    expect(placed(later, [{ personId: "ana", at: at(5) }, { personId: "bo", at: at(5) }])).toEqual({ m4: ["ana", "bo (outside)"] });
    expect(placed(later, reads)).toEqual({ m5: ["ana", "bo"] });
    // Someone who has not read what came before the secret message stays where they are.
    expect(placed(more, [{ personId: "bo", at: at(1) }])).toEqual({ m1: ["bo"] });
    expect(withoutSentOnceSeen(more, reads.slice(1)).map((v) => v.data.status)).toEqual([undefined, undefined, undefined, "sent"]);
  });
});

it("says Sent only until someone has read it", () => {
  const log = [message("m1", 1, "me"), message("m2", 2, "me")];
  expect(withoutSentOnceSeen(log, []).map((v) => v.data.status)).toEqual(["sent", "sent"]);
  expect(withoutSentOnceSeen(log, [{ personId: "bo", at: at(1) }]).map((v) => v.data.status)).toEqual([undefined, "sent"]);
});

it("moves a person forward only", () => {
  const reads = [{ personId: "bo", at: at(3) }];
  expect(withRead(reads, "bo", at(2))).toBe(reads);
  expect(withRead(reads, "bo", at(4))).toEqual([{ personId: "bo", at: at(4) }]);
  expect(withRead(reads, "ana", at(1))).toHaveLength(2);
});
