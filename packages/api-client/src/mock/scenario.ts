/**
 * The mock switch. Every page reads data through the client, so flipping the
 * scenario shows that page's loading, empty and error states, and switching
 * the viewer shows what a Member, Admin or Superadmin may see.
 */
export type MockScenario = "normal" | "empty" | "error";

export interface MockSettings {
  scenario: MockScenario;
  /** Delay before each response, so loading states are visible. */
  delayMs: number;
  /** Who the mock API treats as signed in. */
  viewerId: string;
}

const STORAGE_KEY = "bb.mock";
export const DEFAULT_VIEWER_ID = "usr_tanvir";
const DEFAULTS: MockSettings = { scenario: "normal", delayMs: 300, viewerId: DEFAULT_VIEWER_ID };

type Listener = (settings: MockSettings) => void;

let current: MockSettings = { ...DEFAULTS, ...readStored() };
const listeners = new Set<Listener>();

/** localStorage when the runtime has one (browsers), typed so it also compiles for Workers. */
function storage(): { getItem(key: string): string | null; setItem(key: string, value: string): void } | undefined {
  return (globalThis as { localStorage?: { getItem(key: string): string | null; setItem(key: string, value: string): void } }).localStorage;
}

function readStored(): Partial<MockSettings> {
  try {
    const raw = storage()?.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const out: Partial<MockSettings> = {};
    const { scenario, delayMs, viewerId } = parsed as Record<string, unknown>;
    if (scenario === "normal" || scenario === "empty" || scenario === "error") out.scenario = scenario;
    if (typeof delayMs === "number" && delayMs >= 0 && delayMs <= 5000) out.delayMs = delayMs;
    if (typeof viewerId === "string" && viewerId.startsWith("usr_")) out.viewerId = viewerId;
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
    storage()?.setItem(STORAGE_KEY, JSON.stringify(current));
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
