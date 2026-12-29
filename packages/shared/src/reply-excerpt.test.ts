import { expect, it } from "vitest";
import { replyExcerpt } from "./reply-excerpt";

const of = (text: string, extra: Partial<Parameters<typeof replyExcerpt>[0]> = {}) => replyExcerpt({ text, attachments: [], media: null, ...extra });

it("shows plain words on one line", () => {
  expect(of("**Ship** it [today](https://a.test)\n\n- one\n- `two`")).toBe("Ship it today one, two");
  expect(of("a".repeat(500))).toHaveLength(140);
});

it("says what a message without text was", () => {
  const file = (name: string, mimeType: string) => ({ name, mimeType });
  expect(of("", { attachments: [file("a.png", "image/png")] })).toBe("Photo");
  expect(of("", { attachments: [file("a.webm", "audio/webm")] })).toBe("Voice note");
  expect(of("", { attachments: [file("plan.pdf", "application/pdf")] })).toBe("plan.pdf");
  expect(of("", { attachments: [file("a.png", "image/png"), file("b.png", "image/png")] })).toBe("2 files");
  expect(of("", { media: { kind: "gif", title: "cat" } })).toBe("GIF");
  expect(of("", { media: { kind: "clip", title: "Launch" } })).toBe("Clip: Launch");
});
