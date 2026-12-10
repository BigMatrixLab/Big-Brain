"use client";

import { useState } from "react";
import { Lock, LockOpen } from "lucide-react";
import type { PersonRef, ProjectNote } from "@big-brain/types";
import { Button, Checkbox, Modal, cx } from "@big-brain/ui";

const CHIP =
  "type-meta inline-flex min-h-6 items-center gap-1.5 rounded-full border border-separator bg-surface-raised px-2.5 py-0.5 text-text-muted";

/** Shown to everyone who can read a locked note. Icon and words, never colour alone. */
export function LockedBadge() {
  return (
    <span className={CHIP}>
      <Lock className="bb-ico" aria-hidden />
      Locked
    </span>
  );
}

/** The author's control: lock the note to chosen members, change who, or unlock it. */
export function LockControl({
  note,
  people,
  onChange,
}: {
  note: Pick<ProjectNote, "locked" | "visibleTo" | "author">;
  /** Members of the project. */
  people: PersonRef[];
  onChange: (visibleTo: string[] | null) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={cx(CHIP, "cursor-pointer hover:bg-hover hover:text-text pointer-coarse:min-h-11")} onClick={() => setOpen(true)}>
        {note.locked ? <Lock className="bb-ico" aria-hidden /> : <LockOpen className="bb-ico" aria-hidden />}
        {note.locked ? `Locked to ${note.visibleTo.length} ${note.visibleTo.length === 1 ? "person" : "people"}` : "Lock note"}
      </button>
      {open ? <LockDialog note={note} people={people.filter((p) => p.id !== note.author.id)} onClose={() => setOpen(false)} onChange={onChange} /> : null}
    </>
  );
}

function LockDialog({
  note,
  people,
  onClose,
  onChange,
}: {
  note: Pick<ProjectNote, "locked" | "visibleTo">;
  people: PersonRef[];
  onClose: () => void;
  onChange: (visibleTo: string[] | null) => Promise<void>;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set(note.visibleTo));
  const [busy, setBusy] = useState(false);
  const toggle = (id: string, on: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const run = async (value: string[] | null) => {
    setBusy(true);
    try {
      await onChange(value);
      onClose();
    } finally {
      setBusy(false);
    }
  };
  const chosen = people.filter((p) => picked.has(p.id)).map((p) => p.id);

  return (
    <Modal
      open
      onClose={onClose}
      title="Who can see this note?"
      icon={Lock}
      footer={
        <>
          {note.locked ? (
            <Button variant="secondary" icon={LockOpen} disabled={busy} onClick={() => void run(null)}>
              Unlock note
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={Lock} disabled={chosen.length === 0} busy={busy} busyLabel="Saving..." onClick={() => void run(chosen)}>
            {note.locked ? "Save people" : "Lock note"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="bb-muted m-0 text-[13px]">Only you and the people you tick can open this note. Everyone else, Admins and Superadmins too, cannot see it or find it in the list.</p>
        <ul className="m-0 flex max-h-[320px] list-none flex-col gap-1 overflow-y-auto p-0" aria-label="Project members">
          {people.map((p) => (
            <li key={p.id}>
              <Checkbox label={p.name} description={p.role.name} checked={picked.has(p.id)} onCheckedChange={(on) => toggle(p.id, on)} />
            </li>
          ))}
        </ul>
        <p className="bb-muted m-0 text-[13px]" aria-live="polite">
          {chosen.length === 0 ? "Choose at least one person." : `${chosen.length} ${chosen.length === 1 ? "person" : "people"} chosen.`}
        </p>
      </div>
    </Modal>
  );
}
