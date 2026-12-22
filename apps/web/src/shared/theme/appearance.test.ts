import { describe, expect, it } from "vitest";
import { FUI_ACCENTS, STANDARD_ACCENTS } from "@big-brain/types";
import { ACCENT_OPTIONS } from "./accents";
import { DEFAULT_APPEARANCE, parseAppearance, readStoredAppearance, themeBootstrapScript } from "./appearance";

function fakeDocument() {
  const attributes: Record<string, string> = {};
  const links = ["standard", "fui"].map((theme) => ({
    disabled: false,
    getAttribute: (name: string) => (name === "data-bb-theme" ? theme : null),
  }));
  return {
    attributes,
    links,
    documentElement: { setAttribute: (name: string, value: string) => (attributes[name] = value) },
    querySelectorAll: () => links,
  };
}

function runBootstrap(stored: Record<string, string>, throwOnRead = false) {
  const doc = fakeDocument();
  const storage = {
    getItem: (key: string) => {
      if (throwOnRead) throw new Error("blocked");
      return stored[key] ?? null;
    },
  };
  new Function("document", "localStorage", themeBootstrapScript)(doc, storage);
  return doc;
}

describe("parseAppearance", () => {
  it("accepts known values", () => {
    expect(parseAppearance("fui", "dark", "teal", "cyan")).toEqual({ theme: "fui", mode: "dark", accent: { standard: "teal", fui: "cyan" } });
  });

  it("falls back to dark Standard in green for anything else", () => {
    expect(DEFAULT_APPEARANCE).toEqual({ theme: "standard", mode: "dark", accent: { standard: "green", fui: "green" } });
    expect(parseAppearance("material", 3)).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance(null, undefined)).toEqual(DEFAULT_APPEARANCE);
  });

  it("keeps each theme to its own colours", () => {
    // Radium is an FUI colour only; graphite is Standard only.
    expect(parseAppearance("standard", "auto", "radium", "graphite").accent).toEqual(DEFAULT_APPEARANCE.accent);
  });
});

describe("readStoredAppearance", () => {
  it("survives blocked storage", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readStoredAppearance(blocked)).toEqual(DEFAULT_APPEARANCE);
  });
});

describe("themeBootstrapScript", () => {
  it("defaults to dark Standard in green, with only the Standard stylesheet enabled", () => {
    const doc = runBootstrap({});
    expect(doc.attributes).toEqual({ "data-theme": "standard", "data-mode": "dark", "data-accent": "green" });
    expect(doc.links.map((l) => l.disabled)).toEqual([false, true]);
  });

  it("applies a stored FUI choice", () => {
    const doc = runBootstrap({ "bb.theme": "fui", "bb.mode": "light" });
    expect(doc.attributes["data-theme"]).toBe("fui");
    expect(doc.links.map((l) => l.disabled)).toEqual([true, false]);
    expect(doc.attributes["data-accent"]).toBe("green");
  });

  it("applies the stored colour of the active theme", () => {
    const stored = { "bb.theme": "fui", "bb.accent.fui": "magenta", "bb.accent.standard": "blue" };
    expect(runBootstrap(stored).attributes["data-accent"]).toBe("magenta");
    expect(runBootstrap({ ...stored, "bb.theme": "standard" }).attributes["data-accent"]).toBe("blue");
    expect(runBootstrap({ "bb.theme": "fui", "bb.accent.fui": "neon" }).attributes["data-accent"]).toBe("green");
  });

  it("ignores unknown stored values", () => {
    const doc = runBootstrap({ "bb.theme": "neon", "bb.mode": "sepia" });
    expect(doc.attributes).toEqual({ "data-theme": "standard", "data-mode": "dark", "data-accent": "green" });
  });

  it("still sets defaults when storage throws", () => {
    const doc = runBootstrap({}, true);
    expect(doc.attributes["data-theme"]).toBe("standard");
  });
});

describe("accent palettes", () => {
  it("offer exactly the colours the profile accepts, defaults first", () => {
    expect(ACCENT_OPTIONS.standard.map((o) => o.id)).toEqual([...STANDARD_ACCENTS]);
    expect(ACCENT_OPTIONS.fui.map((o) => o.id)).toEqual([...FUI_ACCENTS]);
    for (const option of [...ACCENT_OPTIONS.standard, ...ACCENT_OPTIONS.fui]) expect(option.swatch).toMatch(/^#[0-9a-f]{6}$/);
  });
});
