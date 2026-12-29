import { expect, it } from "vitest";
import { toBase64Url, toBytes } from "./passkeys";

it("turns every byte into base64url and back", () => {
  for (const length of [1, 2, 3, 256]) {
    const bytes = Uint8Array.from({ length }, (_, i) => 255 - i);
    const text = toBase64Url(bytes.buffer);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(toBytes(text)).toEqual(bytes);
  }
});
