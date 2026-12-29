import { describe, expect, it } from "vitest";
import { imageProblem, pastedImages } from "./images";

const file = (name: string, type: string, size = 10) => ({ name, type, size }) as File;
const clip = (files: File[], text = "", html = "") => ({ files: files as unknown as FileList, getData: (t: string) => (t === "text/html" ? html : text) });

describe("pictures to add", () => {
  it("takes pictures browsers show, up to the limit", () => {
    expect(imageProblem(file("a.png", "image/png"), 100)).toBeNull();
    expect(imageProblem(file("a.svg", "image/svg+xml"), 100)).toContain("PNG, JPG, WebP or GIF");
    expect(imageProblem(file("a.png", "image/png", 3 * 1024 * 1024), 1024 * 1024)).toBe("a.png is 3 MB. Choose an image up to 1 MB.");
  });
  it("reads a screenshot or a copied file as a picture, and text from Word as text", () => {
    const png = file("image.png", "image/png");
    expect(pastedImages(clip([png]))).toEqual([png]);
    expect(pastedImages(clip([png], "", '<img src="x">'))).toEqual([png]);
    expect(pastedImages(clip([png], "image.png"))).toEqual([png]);
    expect(pastedImages(clip([png], "Table", "<table></table>"))).toEqual([]);
    expect(pastedImages(clip([file("a.pdf", "application/pdf")]))).toEqual([]);
  });
});
