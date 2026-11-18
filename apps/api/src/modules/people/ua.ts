import type { DeviceKind } from "@big-brain/types";

// User-agent parsing for the Sessions list ("Chrome 131 on Windows PC"). Pure and cheap.

export interface ParsedAgent {
  device: DeviceKind;
  /** "Windows PC", "iPhone". */
  deviceName: string;
  /** "Chrome 131". */
  browser: string;
}

function major(ua: string, pattern: RegExp): string {
  return ua.match(pattern)?.[1] ?? "";
}

function withVersion(name: string, version: string): string {
  return version ? `${name} ${version}` : name;
}

export function parseUserAgent(ua: string | null | undefined): ParsedAgent {
  const text = ua ?? "";
  let device: DeviceKind = "desktop";
  let deviceName = "Unknown device";
  if (/iPhone/i.test(text)) {
    device = "phone";
    deviceName = "iPhone";
  } else if (/iPad/i.test(text)) {
    device = "tablet";
    deviceName = "iPad";
  } else if (/Android/i.test(text)) {
    device = /Mobile/i.test(text) ? "phone" : "tablet";
    deviceName = device === "phone" ? "Android phone" : "Android tablet";
  } else if (/Windows/i.test(text)) deviceName = "Windows PC";
  else if (/Macintosh|Mac OS X/i.test(text)) deviceName = "Mac";
  else if (/CrOS/i.test(text)) deviceName = "Chromebook";
  else if (/Ubuntu/i.test(text)) deviceName = "Ubuntu PC";
  else if (/Linux|X11/i.test(text)) deviceName = "Linux PC";

  let browser = "Browser";
  if (/Edg(e|A|iOS)?\//.test(text)) browser = withVersion("Edge", major(text, /Edg(?:e|A|iOS)?\/(\d+)/));
  else if (/OPR\//.test(text)) browser = withVersion("Opera", major(text, /OPR\/(\d+)/));
  else if (/Firefox\/|FxiOS\//.test(text)) browser = withVersion("Firefox", major(text, /(?:Firefox|FxiOS)\/(\d+)/));
  else if (/CriOS\/|Chrome\//.test(text)) browser = withVersion("Chrome", major(text, /(?:CriOS|Chrome)\/(\d+)/));
  else if (/Safari\//.test(text)) browser = withVersion("Safari", major(text, /Version\/(\d+)/));
  return { device, deviceName, browser };
}

/** Same device and browser family, ignoring versions, so an update is not a "new device". */
export function deviceFingerprintSource(ua: string | null | undefined): string {
  const p = parseUserAgent(ua);
  return `${p.deviceName}|${p.browser.replace(/\s+\d+$/, "")}`;
}

/** "Chrome on Windows PC", for audit lines and emails. */
export function sessionWords(p: Pick<ParsedAgent, "browser" | "deviceName">): string {
  return `${p.browser.replace(/\s+[\d.]+$/, "")} on ${p.deviceName}`;
}

/** A realistic user agent for a device and browser such as "Chrome 131", used by the demo seed. */
export function userAgentFor(deviceName: string, browser: string): string {
  const [family = "Chrome", version = "131"] = browser.split(" ");
  const chromeLike = (platform: string, mobile = "", edge = "") =>
    `Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version}.0.0.0 ${mobile}Safari/537.36${edge}`;
  const safari = (platform: string, mobile: string) =>
    `Mozilla/5.0 (${platform}) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${version}.0 ${mobile}Safari/${mobile ? "604.1" : "605.1.15"}`;
  if (deviceName === "iPhone") return safari("iPhone; CPU iPhone OS 19_0 like Mac OS X", "Mobile/15E148 ");
  if (deviceName === "iPad") return safari("iPad; CPU OS 19_0 like Mac OS X", "Mobile/15E148 ");
  if (deviceName === "Android phone") return chromeLike("Linux; Android 15; Pixel 8", "Mobile ");
  if (deviceName === "Mac") return family === "Safari" ? safari("Macintosh; Intel Mac OS X 10_15_7", "") : chromeLike("Macintosh; Intel Mac OS X 10_15_7");
  if (deviceName === "Ubuntu PC") {
    return family === "Firefox"
      ? `Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:${version}.0) Gecko/20100101 Firefox/${version}.0`
      : chromeLike("X11; Ubuntu; Linux x86_64");
  }
  return chromeLike("Windows NT 10.0; Win64; x64", "", family === "Edge" ? ` Edg/${version}.0.0.0` : "");
}
