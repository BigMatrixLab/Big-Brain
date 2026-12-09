"use client";

import { useRef, useState } from "react";
import { Lock, Pencil, Users } from "lucide-react";
import type { Clip, ClipVisibility } from "@big-brain/types";
import { Button, IconButton } from "@big-brain/ui";
import { CLIP_TITLE_MAX, clipTitleProblem } from "@/shared/clips/clip-format";

/** The title, with a Rename button. Renaming happens in place: Enter saves, Escape cancels, leaving saves. */
export function RenameCell({ clip, onRename }: { clip: Clip; onRename: (clip: Clip, title: string) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(clip.title);
  const [problem, setProblem] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  if (!clip.canManage) return <span className="min-w-0 truncate">{clip.title}</span>;

  const open = () => {
    done.current = false;
    setValue(clip.title);
    setProblem(undefined);
    setEditing(true);
    setTimeout(() => input.current?.select(), 0);
  };

  const finish = async (save: boolean) => {
    if (done.current) return;
    const next = value.trim();
    if (!save || next === clip.title) {
      done.current = true;
      setEditing(false);
      return;
    }
    const found = clipTitleProblem(next);
    if (found) {
      setProblem(found);
      return;
    }
    done.current = true;
    setSaving(true);
    const ok = await onRename(clip, next);
    setSaving(false);
    if (ok) setEditing(false);
    else {
      done.current = false;
      setProblem("Could not rename. Try again.");
    }
  };

  if (!editing) {
    return (
      <span className="flex min-w-0 items-center gap-1">
        <span className="min-w-0 truncate">{clip.title}</span>
        <IconButton size="sm" icon={Pencil} label={`Rename ${clip.title}`} onClick={open} />
      </span>
    );
  }
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <input
        ref={input}
        value={value}
        maxLength={CLIP_TITLE_MAX}
        disabled={saving}
        aria-label={`Title of ${clip.title}`}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `rename-${clip.id}-problem` : undefined}
        className="bb-input min-h-[36px] w-full min-w-[140px]"
        onChange={(e) => {
          setValue(e.target.value);
          if (problem) setProblem(clipTitleProblem(e.target.value));
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void finish(true);
          } else if (e.key === "Escape") {
            e.stopPropagation();
            void finish(false);
          }
        }}
        onBlur={() => void finish(true)}
      />
      {problem ? (
        <span id={`rename-${clip.id}-problem`} role="alert" className="type-meta text-danger">
          {problem}
        </span>
      ) : null}
    </span>
  );
}

/** Public or Private, as a button that flips it. Shows an icon and a word, never colour alone. */
export function VisibilityCell({ clip, busy, onChange }: { clip: Clip; busy: boolean; onChange: (clip: Clip, visibility: ClipVisibility) => void }) {
  const isPrivate = clip.visibility === "private";
  const Icon = isPrivate ? Lock : Users;
  const word = isPrivate ? "Private" : "Public";
  if (!clip.canManage) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <Icon className="bb-ico" aria-hidden />
        {word}
      </span>
    );
  }
  return (
    <Button
      size="sm"
      variant="ghost"
      icon={Icon}
      disabled={busy}
      aria-label={`${word}. Make ${clip.title} ${isPrivate ? "public" : "private"}`}
      onClick={() => onChange(clip, isPrivate ? "public" : "private")}
    >
      {word}
    </Button>
  );
}
