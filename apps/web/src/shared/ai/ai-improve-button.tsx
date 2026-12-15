"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";

/** Asked once per page load. A failed ask counts as "not set up", so the helper just stays hidden. */
let configured: Promise<boolean> | null = null;
const isConfigured = () => (configured ??= api.ai.status().then((s) => s.configured, () => false));

/** True once the server says the writing helper is set up. */
export function useAiReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    void isConfigured().then((ok) => live && setReady(ok));
    return () => {
      live = false;
    };
  }, []);
  return ready;
}

export interface AiImproveButtonProps {
  /** The text as it is now. Read when the button is pressed, so it is never stale. */
  getText: () => string;
  /** Puts the new text in the box. Called again with the old text on Undo. */
  apply: (text: string) => void;
  /** Tells the box it is being rewritten, so it can show a working effect. */
  onBusyChange?: (busy: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * "Improve writing": one press fixes the grammar and polishes the wording of what is in the box, then offers Undo.
 * While it works the button pulses and says so. The text goes to an outside AI service.
 */
export function AiImproveButton({ getText, apply, onBusyChange, disabled, className }: AiImproveButtonProps) {
  const { toast } = useToast();
  const ready = useAiReady();
  const [busy, setBusy] = useState(false);
  if (!ready) return null;

  const run = async () => {
    const before = getText();
    if (!before.trim()) {
      toast({ title: "Write something first", description: "Then press the sparkles to fix and polish it.", tone: "info" });
      return;
    }
    setBusy(true);
    onBusyChange?.(true);
    try {
      const { text } = await api.ai.improve({ text: before, mode: "polish" });
      if (text === before.trim()) {
        toast({ title: "Nothing to change", description: "It already reads well.", tone: "info" });
      } else {
        apply(text);
        toast({ title: "Writing improved", description: "Grammar fixed and wording polished.", onUndo: () => apply(before) });
      }
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "The writing helper did not answer.", tone: "danger" });
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  return (
    <button
      type="button"
      className={`bb-btn bb-btn--ghost bb-btn--sm inline-flex items-center gap-1.5 ${busy ? "" : "bb-btn--icon"} ${className ?? ""}`}
      aria-label={busy ? "Improving your writing" : "Fix grammar and polish"}
      title="Fix grammar and polish (sent to an AI service)"
      aria-busy={busy}
      disabled={disabled || busy}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => void run()}
    >
      <Sparkles className={`bb-ico ${busy ? "animate-pulse text-accent-text" : ""}`} aria-hidden />
      {busy ? <span className="type-meta text-text-muted">Improving...</span> : null}
    </button>
  );
}
