import { describe, expect, it } from "vitest";
import { formatBytes } from "./format-bytes";

const GB = 1024 ** 3;
const MB = 1024 ** 2;

describe("formatBytes", () => {
  it("formats the sizes the storage page shows", () => {
    expect(formatBytes(3.2 * GB)).toBe("3.2 GB");
    expect(formatBytes(640 * MB)).toBe("640 MB");
    expect(formatBytes(12 * 1024)).toBe("12 KB");
    expect(formatBytes(10 * GB)).toBe("10 GB");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(0)).toBe("0 B");
  });

  it("uses one decimal under 100 and drops a trailing .0", () => {
    expect(formatBytes(1.5 * MB)).toBe("1.5 MB");
    expect(formatBytes(2 * MB)).toBe("2 MB");
    expect(formatBytes(99.96 * MB)).toBe("100 MB");
  });

  it("groups thousands in en-GB and rolls over at 1,024", () => {
    expect(formatBytes(1500 * GB)).toBe("1.5 TB");
    expect(formatBytes(1023.99 * 1024)).toBe("1 MB");
  });

  it("treats bad input as zero", () => {
    expect(formatBytes(-5)).toBe("0 B");
    expect(formatBytes(Number.NaN)).toBe("0 B");
  });
});
