import { describe, expect, it } from "vitest";
import { noteImageAlt, noteImageFileId, noteImageIds, noteImageSrc } from "./note-images";

describe("note images", () => {
  it("reads back the file id it wrote and refuses other addresses", () => {
    expect(noteImageFileId(noteImageSrc("fil_0193ab"))).toBe("fil_0193ab");
    for (const src of ["https://x.y/fil_1", "bb-file:usr_1", "bb-file:fil_1/../x", "javascript:alert(1)", ""]) expect(noteImageFileId(src)).toBeNull();
  });
  it("lists each picture once", () => {
    expect(noteImageIds("![a](bb-file:fil_1) text ![b](bb-file:fil_2)\n![a](bb-file:fil_1) ![c](https://x.y/c.png)")).toEqual(["fil_1", "fil_2"]);
    expect(noteImageIds("no pictures")).toEqual([]);
  });
  it("makes a safe description from the file name", () => {
    expect(noteImageAlt("Login [v2] (final).png")).toBe("Login v2 final");
    expect(noteImageAlt(".png")).toBe("Image");
  });
});
