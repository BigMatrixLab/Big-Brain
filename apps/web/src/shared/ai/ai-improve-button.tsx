"use client";

import { useEffect, useState } from "react";
import { Pencil, Sparkles } from "lucide-react";
import { Menu, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";

/** Asked once per page load. A failed ask counts as "not set up", so the button just stays hidden. */
let configured: Promise<boolean> | null = null;
const isConfigured = () => (configured ??= api.ai.status().then((s) => s.configured, () => false));

export interface AiImproveButtonProps {
  /** The text as it is now. Read when a choice is made, so it is never stale. */
  getText: () => string;
  /** Puts the new text in the box. Called again with the old text on Undo. */
  apply: (text: string) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * "Improve writing": fixes grammar or polishes the wording of what is in the box, then offers Undo.
 * The text goes to an outside AI service, so the menu says so.
 */
export function AiImproveButton({ getText, apply, disabled, className }: AiImproveButtonProps) {
  const { toast } = useToast();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void isConfigured().then((ok) => live && setReady(ok));
    return () => {
      live = false;
    };
  }, []);

  if (!ready) return null;

  const run = async (mode: "fix" | "polish") => {
    const before = getText();
    if (!before.trim()) {
      toast({ title: "Write something first", description: "Then ask for help with the wording.", tone: "info" });
      return;
    }
    setBusy(true);
    try {
      const { text } = await api.ai.improve({ text: before, mode });
      if (text === before.trim()) {
        toast({ title: "Nothing to change", description: "It already reads well.", tone: "info" });
      } else {
        apply(text);
        toast({ title: mode === "fix" ? "Grammar fixed" : "Wording polished", onUndo: () => apply(before) });
      }
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "The writing helper did not answer.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Menu
      label="Improve writing"
      align="start"
      trigger={
        <button type="button" className={`bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm ${className ?? ""}`} aria-label={busy ? "Improving writing" : "Improve writing"} title="Improve writing" aria-busy={busy} disabled={disabled || busy} onMouseDown={(e) => e.preventDefault()}>
          <Sparkles className="bb-ico" aria-hidden />
        </button>
      }
      items={[
        { id: "fix", label: "Fix grammar", description: "Spelling and punctuation only", icon: Pencil, onSelect: () => void run("fix") },
        { id: "polish", label: "Polish wording", description: "Clearer and smoother", icon: Sparkles, onSelect: () => void run("polish") },
      ]}
      header={<p className="type-meta max-w-56 px-3 py-2 text-text-muted">Your text is sent to an AI service to be improved.</p>}
    />
  );
}
