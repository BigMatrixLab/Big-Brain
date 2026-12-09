import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectNote } from "@big-brain/types";
import { AutosaveEngine, DEBOUNCE_MS, resolveTitle, type NoteSaver, type SaveStatus } from "./autosave-engine";
import { readDraft, shouldOfferRestore, writeDraft, clearDraft, type KeepStorage } from "./draft-keep";

const note = (over: Partial<ProjectNote> = {}): ProjectNote =>
  ({ id: "n1", title: "T", body: "b", version: 1, editableByOthers: false, ...over }) as ProjectNote;

function setup(existing: ProjectNote | null = note()) {
  const statuses: SaveStatus[] = [];
  const kept = new Map<string, unknown>();
  let version = existing?.version ?? 0;
  const calls: string[] = [];
  const saver: NoteSaver = {
    create: vi.fn(async (i) => {
      calls.push(`create:${i.title}`);
      version = 1;
      return note({ id: "new1", title: i.title, body: i.body, version });
    }),
    update: vi.fn(async (id, i) => {
      calls.push(`update:v${i.expectedVersion}:${i.body}`);
      version = i.expectedVersion + 1;
      return note({ id, title: i.title, body: i.body, version });
    }),
  };
  const engine = new AutosaveEngine({
    saver,
    note: existing,
    initial: existing ? { title: existing.title, body: existing.body, editableByOthers: existing.editableByOthers } : { title: "", body: "", editableByOthers: false },
    onStatus: (s) => statuses.push(s),
    keep: { write: (id, d) => kept.set(String(id), d), clear: (id) => kept.delete(String(id)) },
    now: () => 0,
  });
  return { engine, saver, statuses, kept, calls };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("autosave engine", () => {
  it("collapses typing into one save after the debounce", async () => {
    const { engine, saver } = setup();
    engine.change({ body: "a" });
    await vi.advanceTimersByTimeAsync(600);
    engine.change({ body: "ab" });
    await vi.advanceTimersByTimeAsync(600);
    expect(saver.update).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(saver.update).toHaveBeenCalledTimes(1);
    expect(saver.update).toHaveBeenCalledWith("n1", expect.objectContaining({ body: "ab", autosave: true, expectedVersion: 1 }));
  });

  it("flushes on demand without waiting", async () => {
    const { engine, saver } = setup();
    engine.change({ body: "x" });
    expect(await engine.flush()).toBe(true);
    expect(saver.update).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(saver.update).toHaveBeenCalledTimes(1);
  });

  it("keeps one save in flight, chains the version and sends the latest text", async () => {
    const { engine, saver, calls } = setup();
    let release!: () => void;
    (saver.update as ReturnType<typeof vi.fn>).mockImplementationOnce(async (id: string, i: { body: string; expectedVersion: number }) => {
      calls.push(`update:v${i.expectedVersion}:${i.body}`);
      await new Promise<void>((r) => (release = r));
      return note({ id, body: i.body, version: i.expectedVersion + 1 });
    });
    engine.change({ body: "one" });
    const first = engine.flush();
    await vi.advanceTimersByTimeAsync(0);
    engine.change({ body: "two" });
    const second = engine.flush(); // joins the running save
    expect(saver.update).toHaveBeenCalledTimes(1);
    release();
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(calls).toEqual(["update:v1:one", "update:v2:two"]);
  });

  it("stops on a 409 and keeps the text", async () => {
    const { engine, saver, statuses, kept } = setup();
    (saver.update as ReturnType<typeof vi.fn>).mockRejectedValueOnce({ code: "conflict" });
    engine.change({ body: "mine" });
    expect(await engine.flush()).toBe(false);
    expect(statuses.at(-1)).toEqual({ kind: "conflict" });
    engine.change({ body: "mine more" });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(saver.update).toHaveBeenCalledTimes(1);
    expect(engine.unconfirmed).toBe(true);
    expect((kept.get("n1") as { body: string }).body).toBe("mine more");
    engine.reset(note({ version: 5, body: "theirs" }));
    expect(engine.status).toEqual({ kind: "idle" });
    engine.change({ body: "after reload" });
    await engine.flush();
    expect(saver.update).toHaveBeenLastCalledWith("n1", expect.objectContaining({ expectedVersion: 5 }));
  });

  it("retries a network error with backoff, then saves", async () => {
    const { engine, saver, statuses, kept } = setup();
    const fn = saver.update as ReturnType<typeof vi.fn>;
    fn.mockRejectedValueOnce({ code: "network_error" }).mockRejectedValueOnce({ code: "network_error" });
    engine.change({ body: "later" });
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(statuses.at(-1)).toEqual({ kind: "offline" });
    expect(kept.has("n1")).toBe(true);
    await vi.advanceTimersByTimeAsync(1999);
    expect(fn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fn).toHaveBeenCalledTimes(2); // after 2 s
    await vi.advanceTimersByTimeAsync(4999);
    expect(fn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fn).toHaveBeenCalledTimes(3); // after 5 s more, succeeds
    expect(statuses.at(-1)?.kind).toBe("saved");
    expect(kept.has("n1")).toBe(false);
  });

  it("retries at once when told the browser is online", async () => {
    const { engine, saver } = setup();
    (saver.update as ReturnType<typeof vi.fn>).mockRejectedValueOnce({ code: "network_error" });
    engine.change({ body: "x" });
    await engine.flush();
    expect(await engine.retryNow()).toBe(true);
    expect(saver.update).toHaveBeenCalledTimes(2);
  });

  it("shows an error for other API errors and retries on demand", async () => {
    const { engine, saver, statuses } = setup();
    (saver.update as ReturnType<typeof vi.fn>).mockRejectedValueOnce(Object.assign(new Error("Server said no"), { code: "server_error" }));
    engine.change({ body: "x" });
    await engine.flush();
    expect(statuses.at(-1)).toEqual({ kind: "error", message: "Server said no" });
    expect(await engine.retryNow()).toBe(true);
  });

  it("creates a new note on the first text, with the title from the first heading", async () => {
    const { engine, saver, kept } = setup(null);
    engine.change({ body: "# Plan\n\nText" });
    expect(kept.has("null")).toBe(true);
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(saver.create).toHaveBeenCalledWith({ title: "Plan", body: "# Plan\n\nText", editableByOthers: false });
    expect(engine.noteId).toBe("new1");
    expect(kept.size).toBe(0);
    engine.change({ body: "# Plan\n\nMore" });
    await engine.flush();
    expect(saver.update).toHaveBeenCalledWith("new1", expect.objectContaining({ expectedVersion: 1 }));
    expect(saver.create).toHaveBeenCalledTimes(1);
  });

  it("creates nothing for an empty new note", async () => {
    const { engine, saver, kept } = setup(null);
    engine.change({ title: "  ", body: "\n" });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await engine.flush()).toBe(true);
    expect(saver.create).not.toHaveBeenCalled();
    expect(kept.size).toBe(0);
  });

  it("derives and trims titles", () => {
    expect(resolveTitle("  Mine  ", "# Other")).toBe("Mine");
    expect(resolveTitle("", "first line")).toBe("first line");
    expect(resolveTitle("", "")).toBe("Untitled note");
    expect(resolveTitle("x".repeat(200), "")).toHaveLength(120);
  });
});

describe("local keep", () => {
  const fake = (): KeepStorage & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
  };
  it("writes, reads and clears under the project and note key", () => {
    const s = fake();
    writeDraft("p1", null, { title: "a", body: "b", baseVersion: 0 }, s);
    expect([...s.data.keys()]).toEqual(["bb:note-draft:p1:new"]);
    expect(readDraft("p1", null, s)).toEqual({ title: "a", body: "b", baseVersion: 0 });
    clearDraft("p1", null, s);
    expect(readDraft("p1", null, s)).toBeNull();
  });
  it("survives broken storage and bad data", () => {
    const bad: KeepStorage = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); }, removeItem: () => { throw new Error("x"); } };
    expect(() => writeDraft("p", "n", { title: "", body: "", baseVersion: 1 }, bad)).not.toThrow();
    expect(readDraft("p", "n", bad)).toBeNull();
    const s = fake();
    s.setItem("bb:note-draft:p:n", "{oops");
    expect(readDraft("p", "n", s)).toBeNull();
  });
  it("offers a restore only when the kept text differs from the server", () => {
    const server = { title: "T", body: "b" };
    expect(shouldOfferRestore(null, server)).toBe(false);
    expect(shouldOfferRestore({ title: "T", body: "b", baseVersion: 1 }, server)).toBe(false);
    expect(shouldOfferRestore({ title: "T", body: "b2", baseVersion: 1 }, server)).toBe(true);
    expect(shouldOfferRestore({ title: "", body: " ", baseVersion: 0 }, null)).toBe(false);
    expect(shouldOfferRestore({ title: "", body: "hi", baseVersion: 0 }, null)).toBe(true);
  });
});
