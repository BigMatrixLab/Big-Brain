import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatEvent } from "@big-brain/types";
import { openConversationSocket } from "./chat";

class FakeSocket {
  static made: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((m: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  closed = false;
  constructor(public url: string) {
    FakeSocket.made.push(this);
  }
  close() {
    this.closed = true;
  }
}

const create = (url: string) => new FakeSocket(url) as unknown as WebSocket;

afterEach(() => {
  FakeSocket.made = [];
  vi.useRealTimers();
});

describe("openConversationSocket", () => {
  it("connects to the conversation over wss and passes events through", () => {
    vi.stubGlobal("WebSocket", FakeSocket);
    const events: ChatEvent[] = [];
    const stop = openConversationSocket("https://api.example.test", "ch_scriptor", (e) => events.push(e), create);
    const socket = FakeSocket.made[0]!;
    expect(socket.url).toBe("wss://api.example.test/ws/conversations/ch_scriptor");
    socket.onmessage?.({ data: JSON.stringify({ type: "typing", person: { id: "usr_nadia" }, typing: true }) });
    socket.onmessage?.({ data: "not json" });
    expect(events).toHaveLength(1);
    stop();
    expect(socket.closed).toBe(true);
    vi.unstubAllGlobals();
  });

  it("reconnects after a drop with growing delays, and not after stop", () => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeSocket);
    const stop = openConversationSocket("http://localhost:8787", "ch_general", () => undefined, create);
    expect(FakeSocket.made[0]!.url.startsWith("ws://")).toBe(true);
    FakeSocket.made[0]!.onclose?.();
    vi.advanceTimersByTime(999);
    expect(FakeSocket.made).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.made).toHaveLength(2);
    FakeSocket.made[1]!.onclose?.();
    vi.advanceTimersByTime(1999);
    expect(FakeSocket.made).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.made).toHaveLength(3);
    stop();
    FakeSocket.made[2]!.onclose?.();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.made).toHaveLength(3);
    vi.unstubAllGlobals();
  });
});

describe("openConversationSocket base URL", () => {
  it("opens /ws/* at the origin when the base URL ends in /api", () => {
    vi.stubGlobal("WebSocket", FakeSocket);
    const stop = openConversationSocket("https://brain.example.test/api", "ch_1", () => undefined, create);
    expect(FakeSocket.made[0]!.url).toBe("wss://brain.example.test/ws/conversations/ch_1");
    stop();
    vi.unstubAllGlobals();
  });
});
