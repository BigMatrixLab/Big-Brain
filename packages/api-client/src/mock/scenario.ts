/**
 * The mock switch. Every page reads data through the client, so flipping the
 * scenario shows that page's loading, empty and error states.
 */
export type MockScenario = "normal" | "empty" | "error";

export interface MockSettings {
  scenario: MockScenario;
  /** Delay before each response, so loading states are visible. */
  delayMs: number;
}

const STORAGE_KEY = "bb.mock";
const DEFAULTS: MockSettings = { scenario: "normal", delayMs: 300 };

type Listener = (settings: MockSettings) => void;

let current: MockSettings = { ...DEFAULTS, ...readStored() };
const listeners = new Set<Listener>();

function readStored(): Partial<MockSettings> {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const out: Partial<MockSettings> = {};
    const { scenario, delayMs } = parsed as Record<string, unknown>;
    if (scenario === "normal" || scenario === "empty" || scenario === "error") out.scenario = scenario;
    if (typeof delayMs === "number" && delayMs >= 0 && delayMs <= 5000) out.delayMs = delayMs;
    return out;
  } catch {
    return {};
  }
}

export function getMockSettings(): MockSettings {
  return current;
}

export function setMockSettings(next: Partial<MockSettings>): MockSettings {
  current = { ...current, ...next };
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Storage can be blocked (private windows). The setting still applies for this tab.
  }
  for (const listener of listeners) listener(current);
  return current;
}

export function subscribeMockSettings(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetMockSettings(): void {
  current = { ...DEFAULTS };
}
