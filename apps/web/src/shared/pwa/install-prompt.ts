/**
 * Keeps the browser's install prompt (Chrome, Edge, Android). The browser fires `beforeinstallprompt` once, early,
 * often before the shell has loaded, so it is captured at start-up and handed over when a screen asks for it.
 */

export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let saved: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

export function getInstallPrompt(): InstallPromptEvent | null {
  return saved;
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function clearInstallPrompt(): void {
  saved = null;
  listeners.forEach((listener) => listener());
}

/** Starts listening. Returns the cleanup. */
export function captureInstallPrompt(): () => void {
  const onPrompt = (event: Event) => {
    event.preventDefault();
    saved = event as InstallPromptEvent;
    listeners.forEach((listener) => listener());
  };
  const onInstalled = () => clearInstallPrompt();
  window.addEventListener("beforeinstallprompt", onPrompt);
  window.addEventListener("appinstalled", onInstalled);
  return () => {
    window.removeEventListener("beforeinstallprompt", onPrompt);
    window.removeEventListener("appinstalled", onInstalled);
  };
}
