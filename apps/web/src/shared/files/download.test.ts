import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadBlob, downloadUrl, safeFileName } from "./download";

interface FakeLink {
  href: string;
  download: string;
  rel: string;
  style: { display: string };
  click: () => void;
  remove: () => void;
}

let clicked: FakeLink[] = [];
let revoked: string[] = [];

beforeEach(() => {
  clicked = [];
  revoked = [];
  vi.useFakeTimers();
  const link = (): FakeLink => {
    const el: FakeLink = { href: "", download: "", rel: "", style: { display: "" }, click: () => clicked.push({ ...el }), remove: () => undefined };
    return el;
  };
  vi.stubGlobal("document", { createElement: link, body: { appendChild: () => undefined } });
  vi.stubGlobal("window", { setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms) });
  vi.stubGlobal("URL", { createObjectURL: () => "blob:test-1", revokeObjectURL: (u: string) => revoked.push(u) });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("downloads", () => {
  it("clicks a hidden link with the file's name", () => {
    downloadUrl("https://api.test/api/v1/files/fil_1/blob?exp=1&sig=a&download=1", "Signed contract.pdf");
    expect(clicked).toHaveLength(1);
    expect(clicked[0]).toMatchObject({ href: "https://api.test/api/v1/files/fil_1/blob?exp=1&sig=a&download=1", download: "Signed contract.pdf" });
  });

  it("saves a Blob and frees its object URL afterwards", () => {
    downloadBlob(new Blob(["a,b"]), "export.csv");
    expect(clicked[0]).toMatchObject({ href: "blob:test-1", download: "export.csv" });
    expect(revoked).toEqual([]);
    vi.advanceTimersByTime(60_000);
    expect(revoked).toEqual(["blob:test-1"]);
  });

  it("keeps names every system accepts", () => {
    expect(safeFileName("রিপোর্ট Q3.pdf")).toBe("রিপোর্ট Q3.pdf");
    expect(safeFileName("a/b\\c:d?.txt")).toBe("a_b_c_d_.txt");
    expect(safeFileName("   ")).toBe("download");
  });
});
