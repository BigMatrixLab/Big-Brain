import { describe, expect, it } from "vitest";
import type { VoicePresencePerson } from "@big-brain/types";
import { withoutPerson } from "./presence";

const person = (id: string, devices = 1): VoicePresencePerson => ({ id, name: id, speaking: false, muted: false, camera: false, sharing: false, devices });

describe("withoutPerson", () => {
  it("removes a person who left their only device", () => {
    expect(withoutPerson([person("a"), person("b")], "a").map((p) => p.id)).toEqual(["b"]);
  });

  it("keeps a person who still has another device in the room", () => {
    expect(withoutPerson([person("a", 2)], "a")).toEqual([person("a", 1)]);
  });

  it("removes them whatever the device count when they left everywhere", () => {
    expect(withoutPerson([person("a", 2)], "a", true)).toEqual([]);
  });

  it("leaves other people untouched", () => {
    const list = [person("a"), person("b", 2)];
    expect(withoutPerson(list, "c")).toEqual(list);
  });
});
