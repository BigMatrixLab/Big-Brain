import { describe, expect, it } from "vitest";
import { chooseDevicePrompt } from "./device";

const base = { mobile: false, installed: false, permission: "default" as const, push: "supported" as const };

describe("chooseDevicePrompt", () => {
  it("asks a phone that is not installed to install first", () => {
    expect(chooseDevicePrompt({ ...base, mobile: true })).toBe("install");
    expect(chooseDevicePrompt({ ...base, mobile: true, push: "needs-install" })).toBe("install");
  });

  it("asks an installed phone with notifications off to turn them on", () => {
    expect(chooseDevicePrompt({ ...base, mobile: true, installed: true })).toBe("notifications");
    expect(chooseDevicePrompt({ ...base, mobile: true, installed: true, permission: "denied" })).toBe("notifications");
  });

  it("asks a computer with notifications off to turn them on, never to install", () => {
    expect(chooseDevicePrompt(base)).toBe("notifications");
  });

  it("stays quiet once notifications are on", () => {
    expect(chooseDevicePrompt({ ...base, permission: "granted" })).toBeNull();
    expect(chooseDevicePrompt({ ...base, mobile: true, installed: true, permission: "granted" })).toBeNull();
  });

  it("stays quiet where the browser cannot do push", () => {
    expect(chooseDevicePrompt({ ...base, push: "unsupported", permission: null })).toBeNull();
    expect(chooseDevicePrompt({ ...base, mobile: true, installed: true, push: "unsupported", permission: null })).toBeNull();
  });
});
