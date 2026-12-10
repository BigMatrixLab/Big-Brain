"use client";

import { useRef, useState } from "react";
import { BarChart3, Camera, Command, FileText, Image as ImageIcon, Mic, Music, Plus } from "lucide-react";
import { IconButton, Menu, type MenuEntry } from "@big-brain/ui";
import { VoiceNoteDialog } from "./voice-note-dialog";

type Kind = "media" | "camera" | "document" | "audio";

const ACCEPT: Record<Kind, string> = {
  media: "image/*,video/*",
  camera: "image/*",
  document: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.odt,.ods,.zip",
  audio: "audio/*",
};

export interface AttachMenuProps {
  disabled?: boolean;
  onAttachFiles: (files: File[]) => void;
  /** Opens the poll form. Adds Poll to the menu. */
  onPoll?: () => void;
  /** Opens the slash command list. Adds Commands to the menu, for phones where there is no habit of typing "/". */
  onCommands?: () => void;
}

/**
 * The + button: Photos and videos, Camera, Document, Audio, Voice note and Poll, like a messaging app.
 * The button keeps the name "Attach file" so keyboard and screen reader users find it as before.
 */
export function AttachMenu({ disabled, onAttachFiles, onPoll, onCommands }: AttachMenuProps) {
  const inputs = useRef<Partial<Record<Kind, HTMLInputElement | null>>>({});
  const [recording, setRecording] = useState(false);

  const pick = (kind: Kind) => () => inputs.current[kind]?.click();
  const items: MenuEntry[] = [
    { id: "media", label: "Photos and videos", icon: ImageIcon, onSelect: pick("media") },
    { id: "camera", label: "Camera", icon: Camera, onSelect: pick("camera") },
    { id: "document", label: "Document", icon: FileText, onSelect: pick("document") },
    { id: "audio", label: "Audio", icon: Music, onSelect: pick("audio") },
    { id: "voice", label: "Voice note", icon: Mic, onSelect: () => setRecording(true) },
    ...(onCommands ? [{ id: "commands", label: "Commands", description: "Poll, meme, remind, schedule and more", icon: Command, onSelect: onCommands } satisfies MenuEntry] : []),
    ...(onPoll ? [{ id: "poll", label: "Poll", icon: BarChart3, onSelect: onPoll } satisfies MenuEntry] : []),
  ];

  return (
    <>
      <Menu label="Attach" align="start" items={items} trigger={<IconButton label="Attach file" tooltip="Attach" icon={Plus} size="sm" disabled={disabled} />} />
      {(Object.keys(ACCEPT) as Kind[]).map((kind) => (
        <input
          key={kind}
          ref={(el) => {
            inputs.current[kind] = el;
          }}
          type="file"
          multiple={kind !== "camera"}
          accept={ACCEPT[kind]}
          {...(kind === "camera" ? { capture: "environment" as const } : {})}
          className="bb-sr"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length > 0 && !disabled) onAttachFiles(files);
            e.target.value = "";
          }}
        />
      ))}
      <VoiceNoteDialog open={recording} onClose={() => setRecording(false)} onAttach={(file) => onAttachFiles([file])} />
    </>
  );
}
