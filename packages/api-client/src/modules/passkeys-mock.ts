import type { Passkey } from "@big-brain/types";

/** The mock's passkeys. Kept in localStorage where there is one, so they still sign in after a reload. */
export interface MockPasskey extends Passkey {
  personId: string;
  credentialId: string;
}

const KEY = "bb.mock.passkeys";
let memory: MockPasskey[] = [];

// This package also type-checks without browser types.
const storage = () => (globalThis as { localStorage?: { getItem(key: string): string | null; setItem(key: string, value: string): void } }).localStorage;

export function mockPasskeys(): MockPasskey[] {
  try {
    const raw = storage()?.getItem(KEY);
    if (raw) return JSON.parse(raw) as MockPasskey[];
  } catch {
    // Blocked storage: memory only.
  }
  return memory;
}

export function saveMockPasskeys(rows: MockPasskey[]): void {
  memory = rows;
  try {
    storage()?.setItem(KEY, JSON.stringify(rows));
  } catch {
    // Memory only.
  }
}
