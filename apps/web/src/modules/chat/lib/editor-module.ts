"use client";

/** Loads the chat editor chunk once. Resolves when it is in the browser cache, so the lazy component mounts at once. */
let loaded = false;
let pending: Promise<void> | null = null;

export function isChatEditorLoaded(): boolean {
  return loaded;
}

export function loadChatEditor(): Promise<void> {
  pending ??= import("@/shared/rich-editor/chat-editor").then(
    () => {
      loaded = true;
    },
    (error) => {
      pending = null; // allow a retry on the next call
      throw error;
    },
  );
  return pending;
}

/** Starts loading when the browser is idle, so the editor is ready before the first click. Returns a cancel function. */
export function prefetchChatEditorWhenIdle(): () => void {
  if (loaded || pending) return () => {};
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void });
  if (idle.requestIdleCallback) {
    const id = idle.requestIdleCallback(() => void loadChatEditor().catch(() => {}), { timeout: 3000 });
    return () => idle.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(() => void loadChatEditor().catch(() => {}), 1500);
  return () => window.clearTimeout(id);
}
