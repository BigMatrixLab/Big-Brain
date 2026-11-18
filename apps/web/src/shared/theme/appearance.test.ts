import { describe, expect, it } from "vitest";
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
    expect(parseAppearance("fui", "dark")).toEqual({ theme: "fui", mode: "dark" });
  });

  it("falls back to Standard and auto for anything else", () => {
    expect(parseAppearance("material", 3)).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance(null, undefined)).toEqual(DEFAULT_APPEARANCE);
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
  it("defaults to Standard, auto, with only the Standard stylesheet enabled", () => {
    const doc = runBootstrap({});
    expect(doc.attributes).toEqual({ "data-theme": "standard", "data-mode": "auto" });
    expect(doc.links.map((l) => l.disabled)).toEqual([false, true]);
  });

  it("applies a stored FUI choice", () => {
    const doc = runBootstrap({ "bb.theme": "fui", "bb.mode": "light" });
    expect(doc.attributes["data-theme"]).toBe("fui");
    expect(doc.links.map((l) => l.disabled)).toEqual([true, false]);
  });

  it("ignores unknown stored values", () => {
    const doc = runBootstrap({ "bb.theme": "neon", "bb.mode": "sepia" });
    expect(doc.attributes).toEqual({ "data-theme": "standard", "data-mode": "auto" });
  });

  it("still sets defaults when storage throws", () => {
    const doc = runBootstrap({}, true);
    expect(doc.attributes["data-theme"]).toBe("standard");
  });
});
