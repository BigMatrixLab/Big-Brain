import { describe, expect, it } from "vitest";
import { improveMock, mockAiApi } from "./ai";

describe("mock writing helper", () => {
  it("fixes capitals and spacing, and polish adds a full stop", () => {
    expect(improveMock("  i  think so", "fix")).toBe("I think so");
    expect(improveMock("i think so", "polish")).toBe("I think so.");
    expect(improveMock("Done!", "polish")).toBe("Done!");
  });
  it("answers through the client", async () => {
    const api = mockAiApi();
    expect((await api.status()).configured).toBe(true);
    expect(await api.improve({ text: "hello  world" })).toEqual({ text: "Hello world", model: "mock" });
  });
});
