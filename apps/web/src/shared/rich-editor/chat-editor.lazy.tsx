"use client";

import dynamic from "next/dynamic";
import type { ChatEditorProps } from "./chat-editor";

function ChatEditorSkeleton({ className }: { className?: string }) {
  return <div className={`bb-chated ${className ?? ""}`.trim()} role="status" aria-label="Loading editor" aria-busy="true" />;
}

/** The chat editor is its own chunk. Load it when the composer is first focused; show a plain input until then. */
export const LazyChatEditor = dynamic<ChatEditorProps>(() => import("./chat-editor").then((m) => m.ChatEditor), {
  ssr: false,
  loading: () => <ChatEditorSkeleton />,
});

export type { ChatEditorHandle, ChatEditorProps, ChatFormat, ChatSuggestionKey } from "./chat-editor-types";
