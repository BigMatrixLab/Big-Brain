import { describe, expect, it } from "vitest";
import type { FileManifestRow } from "@big-brain/types";
import { csvCell, manifestFileName, manifestToCsv, manifestToJson } from "./manifest-file";

const row: FileManifestRow = {
  id: "fil_1",
  filename: 'Grant, "final".pdf',
  contentType: "application/pdf",
  sizeBytes: 1234,
  sha256: null,
  module: "library",
  bucket: "r2-main",
  r2Key: "library/fil_1",
  createdAt: "2026-12-04T10:00:00.000Z",
  uploadedBy: "usr_tanvir",
  entity: "Lab",
  project: null,
  path: "Library/Lab/MoU/বাংলা চুক্তি (v1).pdf",
};

describe("manifest CSV", () => {
  it("starts with a BOM and the header, and ends each line with CRLF", () => {
    const csv = manifestToCsv([row]);
    expect(csv.startsWith("﻿id,filename,contentType,sizeBytes,sha256,module,bucket,r2Key,createdAt,uploadedBy,entity,project,path\r\n")).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(csv.split("\r\n")).toHaveLength(3);
  });

  it("quotes commas, quotes and line breaks and leaves null empty", () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(42)).toBe("42");
    const line = manifestToCsv([row]).split("\r\n")[1];
    expect(line).toContain('"Grant, ""final"".pdf"');
    expect(line).toContain("1234,,library");
    expect(line).toContain("বাংলা চুক্তি");
  });

  it("neutralises spreadsheet formulas in text", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("@sum")).toBe("'@sum");
    expect(csvCell("-x.pdf")).toBe("'-x.pdf");
  });
});

describe("manifest JSON and file name", () => {
  it("keeps every field", () => {
    expect(JSON.parse(manifestToJson([row]))).toEqual([row]);
  });

  it("dates the name in Dhaka", () => {
    expect(manifestFileName("csv", "2026-12-05T10:00:00Z")).toBe("big-brain-files-2026-12-05.csv");
    // 20:30 UTC on the 5th is already the 6th in Dhaka.
    expect(manifestFileName("json", "2026-12-05T20:30:00Z")).toBe("big-brain-files-2026-12-06.json");
  });
});
