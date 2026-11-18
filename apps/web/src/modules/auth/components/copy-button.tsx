"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button, type ButtonSize } from "@big-brain/ui";

/** Copies text and says so in place for 2 seconds. Screen readers hear the result. */
export function CopyButton({
  text,
  label,
  size = "sm",
  variant = "secondary",
}: {
  text: string;
  /** Verb plus noun: "Copy key", "Copy codes". */
  label: string;
  size?: ButtonSize;
  variant?: "secondary" | "ghost" | "default";
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), state === "copied" ? 2000 : 6000);
    return () => clearTimeout(timer);
  }, [state]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  };

  return (
    <span className="inline-flex flex-col gap-1">
      <Button variant={variant} size={size} icon={state === "copied" ? Check : Copy} onClick={copy}>
        {state === "copied" ? "Copied" : label}
      </Button>
      <span role="status" className={state === "failed" ? "type-meta text-danger" : "bb-sr"}>
        {state === "copied" ? "Copied to the clipboard." : state === "failed" ? "Could not copy. Select the text and copy it yourself." : ""}
      </span>
    </span>
  );
}
