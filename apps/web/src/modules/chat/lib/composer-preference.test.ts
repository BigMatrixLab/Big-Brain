import { describe, expect, it } from "vitest";
import { COMPOSER_PREF_KEY, parseComposerPreference, readComposerPreference, writeComposerPreference } from "./composer-preference";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
}

describe("composer preference", () => {
  it("defaults to rich for missing or unknown values", () => {
    expect(parseComposerPreference(null)).toBe("rich");
    expect(parseComposerPreference("")).toBe("rich");
    expect(parseComposerPreference("fancy")).toBe("rich");
    expect(readComposerPreference(null)).toBe("rich");
  });
  it("reads plain from storage under bb:chat-composer", () => {
    expect(COMPOSER_PREF_KEY).toBe("bb:chat-composer");
    expect(readComposerPreference(fakeStorage({ "bb:chat-composer": "plain" }))).toBe("plain");
    expect(readComposerPreference(fakeStorage({ "bb:chat-composer": "rich" }))).toBe("rich");
  });
  it("writes and reads back", () => {
    const storage = fakeStorage();
    writeComposerPreference("plain", storage);
    expect(storage.data[COMPOSER_PREF_KEY]).toBe("plain");
    expect(readComposerPreference(storage)).toBe("plain");
    writeComposerPreference("rich", storage);
    expect(readComposerPreference(storage)).toBe("rich");
  });
  it("survives storage that throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readComposerPreference(broken)).toBe("rich");
    expect(() => writeComposerPreference("plain", broken)).not.toThrow();
  });
});
