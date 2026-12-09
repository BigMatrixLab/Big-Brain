import { describe, expect, it } from "vitest";
import type { Clip, ClipUsage } from "@big-brain/types";
import {
  CLIP_FILE_PROBLEM,
  CLIP_LENGTH_PROBLEM,
  clipFileProblem,
  clipLengthProblem,
  clipTitleProblem,
  deleteProgressLabel,
  filterClips,
  filterManaged,
  formatBytes,
  formatClipDuration,
  mineUsageView,
  sortClips,
  titleFromFileName,
  usageByPerson,
  wouldExceed,
} from "./clip-format";

const MB = 1024 * 1024;
const person = (id: string, name: string) => ({ id, name, role: "member", avatarUrl: null }) as unknown as NonNullable<Clip["owner"]>;

function clip(over: Partial<Clip> & { id: string }): Clip {
  return {
    title: over.id,
    system: false,
    owner: person("p1", "Nadia"),
    visibility: "public",
    sizeBytes: MB,
    durationMs: 4000,
    width: 640,
    height: 360,
    createdAt: "2026-11-01T00:00:00Z",
    mine: false,
    canManage: false,
    ...over,
  };
}

const usage = (mine: number, total = mine): ClipUsage => ({ mineBytes: mine, mineLimitBytes: 100 * MB, totalBytes: total, totalLimitBytes: 1024 * MB });

describe("formatting", () => {
  it("shows a length as m:ss, rounding up", () => {
    expect(formatClipDuration(4000)).toBe("0:04");
    expect(formatClipDuration(3200)).toBe("0:04");
    expect(formatClipDuration(10_000)).toBe("0:10");
    expect(formatClipDuration(0)).toBe("0:00");
    expect(formatClipDuration(65_000)).toBe("1:05");
  });
  it("shows sizes in plain units", () => {
    expect(formatBytes(375 * 1024)).toBe("375 KB");
    expect(formatBytes(1.5 * MB)).toBe("1.5 MB");
    expect(formatBytes(42 * MB)).toBe("42 MB");
    expect(formatBytes(300)).toBe("300 B");
  });
});

describe("file checks", () => {
  it("accepts an MP4 under 15 MB", () => {
    expect(clipFileProblem({ name: "a.mp4", type: "video/mp4", size: 375 * 1024 })).toBeUndefined();
    expect(clipFileProblem({ name: "a.mp4", type: "", size: 100 })).toBeUndefined();
  });
  it("rejects other types, empty files and files over 15 MB", () => {
    expect(clipFileProblem({ name: "a.mov", type: "video/quicktime", size: 100 })).toBe(CLIP_FILE_PROBLEM);
    expect(clipFileProblem({ name: "a.mp4", type: "video/mp4", size: 15 * MB + 1 })).toBe(CLIP_FILE_PROBLEM);
    expect(clipFileProblem({ name: "a.mp4", type: "video/mp4", size: 0 })).toBe(CLIP_FILE_PROBLEM);
  });
  it("rejects clips over 10 seconds, with a little rounding room", () => {
    expect(clipLengthProblem(10_000)).toBeUndefined();
    expect(clipLengthProblem(10_040)).toBeUndefined();
    expect(clipLengthProblem(10_500)).toBe(CLIP_LENGTH_PROBLEM);
    expect(clipLengthProblem(Number.NaN)).toBe(CLIP_FILE_PROBLEM);
  });
});

describe("titles", () => {
  it("builds a title from the file name", () => {
    expect(titleFromFileName("I will be back.mp4")).toBe("I will be back");
    expect(titleFromFileName("my_clip_v2.final.MP4")).toBe("my clip v2.final");
    expect(titleFromFileName("x".repeat(100) + ".mp4")).toHaveLength(60);
  });
  it("needs a title of 1 to 60 characters", () => {
    expect(clipTitleProblem("  ")).toMatch(/title/);
    expect(clipTitleProblem("ok")).toBeUndefined();
    expect(clipTitleProblem("x".repeat(61))).toMatch(/60/);
  });
});

describe("usage", () => {
  it("computes the bar and warns near the limit", () => {
    expect(mineUsageView(usage(42 * MB))).toMatchObject({ used: "42 MB", limit: "100 MB", percent: 42, near: false, full: false });
    expect(mineUsageView(usage(95 * MB))).toMatchObject({ percent: 95, near: true, full: false });
    expect(mineUsageView(usage(100 * MB))).toMatchObject({ percent: 100, full: true });
  });
  it("blocks a file that would go over a limit, but never a system clip", () => {
    expect(wouldExceed(usage(90 * MB), 5 * MB, false)).toBeNull();
    expect(wouldExceed(usage(98 * MB), 5 * MB, false)).toBe("person");
    expect(wouldExceed(usage(1 * MB, 1022 * MB), 5 * MB, false)).toBe("total");
    expect(wouldExceed(usage(99 * MB, 1023 * MB), 10 * MB, true)).toBeNull();
  });
  it("sums storage per person and leaves system clips out", () => {
    const rows = usageByPerson([
      clip({ id: "a", sizeBytes: 3 * MB }),
      clip({ id: "b", sizeBytes: 2 * MB }),
      clip({ id: "c", owner: person("p2", "Farhan"), sizeBytes: 9 * MB }),
      clip({ id: "s", system: true, owner: null, sizeBytes: 50 * MB }),
    ]);
    expect(rows).toEqual([
      { id: "p2", name: "Farhan", clips: 1, bytes: 9 * MB },
      { id: "p1", name: "Nadia", clips: 2, bytes: 5 * MB },
    ]);
  });
});

describe("picker filter and sorting", () => {
  const list = [clip({ id: "1", title: "I will be back", mine: true }), clip({ id: "2", title: "Nice work" }), clip({ id: "3", title: "Back to work", mine: true })];
  it("filters by tab and search text", () => {
    expect(filterClips(list, "all", "").map((c) => c.id)).toEqual(["1", "2", "3"]);
    expect(filterClips(list, "mine", "").map((c) => c.id)).toEqual(["1", "3"]);
    expect(filterClips(list, "all", " BACK ").map((c) => c.id)).toEqual(["1", "3"]);
    expect(filterClips(list, "mine", "nice")).toEqual([]);
  });
  it("sorts by title without case, and ties go newest first", () => {
    const rows = [
      clip({ id: "b", title: "beta", createdAt: "2026-01-01T00:00:00Z" }),
      clip({ id: "A", title: "Alpha" }),
      clip({ id: "b2", title: "Beta", createdAt: "2026-02-01T00:00:00Z" }),
    ];
    expect(sortClips(rows, "title", "asc").map((c) => c.id)).toEqual(["A", "b2", "b"]);
    expect(sortClips(rows, "title", "desc").map((c) => c.id)).toEqual(["b2", "b", "A"]);
    expect(sortClips([clip({ id: "x", sizeBytes: 5 }), clip({ id: "y", sizeBytes: 2 })], "sizeBytes", "asc").map((c) => c.id)).toEqual(["y", "x"]);
  });
  it("filters the Superadmin view by owner, system and text", () => {
    const rows = [
      clip({ id: "1", title: "One" }),
      clip({ id: "2", title: "Two", owner: person("p2", "Farhan") }),
      clip({ id: "3", title: "Three", system: true, owner: null }),
    ];
    expect(filterManaged(rows, "all", "").length).toBe(3);
    expect(filterManaged(rows, "system", "").map((c) => c.id)).toEqual(["3"]);
    expect(filterManaged(rows, "p2", "").map((c) => c.id)).toEqual(["2"]);
    expect(filterManaged(rows, "all", "farhan").map((c) => c.id)).toEqual(["2"]);
  });
  it("words the delete progress", () => {
    expect(deleteProgressLabel(12, 40)).toBe("Deleting 12 of 40...");
    expect(deleteProgressLabel(41, 40)).toBe("Deleting 40 of 40...");
  });
});
