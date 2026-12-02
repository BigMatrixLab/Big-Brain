"use client";

import { Fragment, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Command } from "lucide-react";
import { Kbd, Modal } from "@big-brain/ui";
import type { NavItem } from "@/shared/nav/routes";
import { createSequenceTracker, isCommandMenuKey, isPlainKey, isTypingTarget } from "./lib/shortcuts";
import { useShell } from "./shell-context";

function modalOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}

/**
 * Global shortcuts: Ctrl/Cmd+K and "/" open the command menu, "?" lists the
 * shortcuts, "g h", "g p", "g c", "g l" go to Home, Projects, Chat and Log Book.
 * Single keys never fire while typing or while a dialog is open.
 */
export function useGlobalShortcuts(nav: NavItem[]): void {
  const router = useRouter();
  const { overlay, open, close } = useShell();
  const state = useRef({ overlay, nav });
  state.current = { overlay, nav };

  useEffect(() => {
    const track = createSequenceTracker();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const { overlay: current, nav: items } = state.current;

      if (isCommandMenuKey(event)) {
        if (current === "command") {
          event.preventDefault();
          close();
        } else if (!modalOpen()) {
          event.preventDefault();
          open("command");
        }
        return;
      }

      if (!isPlainKey(event) || isTypingTarget(event.target) || modalOpen()) return;

      if (event.key === "/") {
        event.preventDefault();
        open("command");
        return;
      }
      if (event.key === "?") {
        event.preventDefault();
        open("shortcuts");
        return;
      }
      const label = track(event.key);
      if (!label) return;
      const item = items.find((i) => i.label === label);
      if (item) {
        event.preventDefault();
        router.push(item.href);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [router, open, close]);
}

interface ShortcutRow {
  label: string;
  /** Keys pressed together. */
  keys?: string[];
  /** Keys pressed one after the other. */
  sequence?: string[];
}

const GROUPS: { title: string; rows: ShortcutRow[] }[] = [
  {
    title: "Everywhere",
    rows: [
      { label: "Open the command menu", keys: ["Mod", "K"] },
      { label: "Search pages, projects, cards, people and more", keys: ["/"] },
      { label: "Show keyboard shortcuts", keys: ["?"] },
      { label: "Close a dialog or menu", keys: ["Esc"] },
    ],
  },
  {
    title: "Go to",
    rows: [
      { label: "Home", sequence: ["G", "H"] },
      { label: "Projects", sequence: ["G", "P"] },
      { label: "Chat", sequence: ["G", "C"] },
      { label: "Log Book", sequence: ["G", "L"] },
    ],
  },
];

/** The "?" dialog listing every shortcut. */
export function ShortcutsDialog() {
  const { overlay, close } = useShell();
  return (
    <Modal open={overlay === "shortcuts"} onClose={close} title="Keyboard shortcuts" icon={Command} className="w-[480px]">
      <div className="flex flex-col gap-5">
        {GROUPS.map((group) => (
          <section key={group.title} className="flex flex-col gap-1">
            <h3 className="bb-label m-0">{group.title}</h3>
            <dl className="m-0 flex flex-col">
              {group.rows.map((row) => (
                <div key={row.label} className="flex min-h-9 items-center justify-between gap-4 border-b border-separator py-1.5 last:border-b-0">
                  <dt className="type-ui text-text">{row.label}</dt>
                  <dd className="m-0 flex shrink-0 items-center gap-1 text-text-muted">
                    {row.keys ? (
                      <kbd className="inline-flex items-center gap-1 font-[inherit]">
                        {row.keys.map((k) => (
                          <Kbd key={k}>{k}</Kbd>
                        ))}
                      </kbd>
                    ) : null}
                    {row.sequence?.map((k, i) => (
                      <Fragment key={`${k}-${i}`}>
                        {i > 0 ? <span className="type-meta">then</span> : null}
                        <Kbd>{k}</Kbd>
                      </Fragment>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className="bb-muted m-0 type-meta">Single-key shortcuts do nothing while you are typing in a field.</p>
      </div>
    </Modal>
  );
}
