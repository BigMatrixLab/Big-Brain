"use client";

import { cloneElement, useEffect, useId, useState, useSyncExternalStore } from "react";
import { FlaskConical, KeyRound, X } from "lucide-react";
import { SelectControl, type SelectControlProps } from "@big-brain/ui";
import {
  getMockSettings,
  mockPeople,
  setMockSettings,
  subscribeMockSettings,
  type MockScenario,
} from "@big-brain/api-client";
import { api } from "@/shared/api/client";
import { useAppearance } from "@/shared/theme/theme-provider";
import type { Mode, Theme } from "@/shared/theme/appearance";
import { markFreshSignIn } from "@/shell/sign-in-prompts";

const LEVEL: Record<string, string> = { member: "Member", admin: "Admin", superadmin: "Superadmin" };

/**
 * Floating developer panel, shown only while the app runs on mock data.
 * Switches theme, mode, the mock scenario (normal, empty, error) and who is
 * signed in, so every page's states and permission views are reachable.
 * Changing the viewer or scenario reloads data by remounting the page.
 */
const OPEN_EVENT = "bb:open-mock-panel";

/** Opens the mock panel from anywhere (the shell's Help menu uses this). */
export function openMockPanel(): void {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/**
 * `trigger="floating"` shows the corner button (public pages, dev pages).
 * `trigger="menu"` hides it; the panel opens from the shell's Help menu instead,
 * so the button never covers page controls such as the chat Send button.
 */
export function MockPanel({ trigger = "floating" }: { trigger?: "floating" | "menu" }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);
  const mock = useSyncExternalStore(subscribeMockSettings, getMockSettings, getMockSettings);
  const { theme, mode, setTheme, setMode } = useAppearance();
  if (api.mode !== "mock") return null;

  if (!open) {
    if (trigger === "menu") return null;
    return (
      <button
        type="button"
        className="bb-btn bb-btn--secondary bb-btn--sm fixed right-4 bottom-20 z-50 sm:bottom-4"
        onClick={() => setOpen(true)}
        aria-label="Open the mock data panel"
        title="Mock data panel"
      >
        <FlaskConical className="bb-ico" aria-hidden />
        Mock
      </button>
    );
  }

  return (
    <section
      aria-label="Mock data panel"
      className="bb-panel fixed right-4 bottom-20 z-50 w-72 max-w-[calc(100vw-2rem)] sm:bottom-4"
    >
      <div className="bb-panel__head">
        <span className="bb-label">Mock data</span>
        <button type="button" className="bb-btn bb-btn--ghost bb-btn--sm bb-btn--icon" onClick={() => setOpen(false)} aria-label="Close the mock data panel">
          <X className="bb-ico" aria-hidden />
        </button>
      </div>
      <div className="bb-panel__body flex flex-col gap-3">
        <Field label="Signed in as">
          <SelectControl value={mock.viewerId} onChange={(e) => setMockSettings({ viewerId: e.target.value })}>
            {mockPeople
              .filter((p) => p.status === "active")
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.role.name}, {LEVEL[p.level]})
                </option>
              ))}
          </SelectControl>
        </Field>
        <Field label="Data">
          <SelectControl value={mock.scenario} onChange={(e) => setMockSettings({ scenario: e.target.value as MockScenario })}>
            <option value="normal">Normal</option>
            <option value="empty">Empty lists</option>
            <option value="error">Server error</option>
          </SelectControl>
        </Field>
        <Field label="Delay">
          <SelectControl value={mock.delayMs} onChange={(e) => setMockSettings({ delayMs: Number(e.target.value) })}>
            <option value={0}>None</option>
            <option value={300}>300 ms</option>
            <option value={1500}>1.5 s (check loading states)</option>
          </SelectControl>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Theme">
            <SelectControl value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
              <option value="standard">Standard</option>
              <option value="fui">FUI</option>
            </SelectControl>
          </Field>
          <Field label="Mode">
            <SelectControl value={mode} disabled={theme === "fui"} onChange={(e) => setMode(e.target.value as Mode)}>
              <option value="auto">Auto</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </SelectControl>
          </Field>
        </div>
        <button
          type="button"
          className="bb-btn bb-btn--secondary bb-btn--sm justify-center"
          onClick={() => {
            markFreshSignIn();
            window.location.reload();
          }}
        >
          <KeyRound className="bb-ico" aria-hidden />
          Simulate fresh sign-in
        </button>
        <p className="bb-muted m-0 text-[12px]">Reloads and shows the 2FA reminder and missing Log Book weeks, as after signing in.</p>
      </div>
    </section>
  );
}

/** A labelled dropdown in the panel: the same SelectControl as everywhere else. */
function Field({ label, children }: { label: string; children: React.ReactElement<SelectControlProps> }) {
  const id = useId();
  return (
    <div className="bb-field min-w-0">
      <label className="bb-label" htmlFor={id}>
        {label}
      </label>
      {cloneElement(children, { id })}
    </div>
  );
}

/** Key that changes whenever the mock scenario or viewer changes; use it to remount data views. */
export function useMockKey(): string {
  const mock = useSyncExternalStore(subscribeMockSettings, getMockSettings, getMockSettings);
  return `${mock.scenario}:${mock.viewerId}:${mock.delayMs}`;
}
