"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import type { ChatPerson } from "@big-brain/types";
import { Button, Checkbox, Modal } from "@big-brain/ui";

/**
 * /secret: choose who can see the next message. The sender always can. Nothing is sent
 * here; the choice is kept on the message box until the message is sent or cleared.
 */
export function SecretDialog({
  open,
  onClose,
  people,
  initial,
  onChoose,
}: {
  open: boolean;
  onClose: () => void;
  /** Everyone in the conversation except the sender. */
  people: ChatPerson[];
  initial: string[];
  onChoose: (ids: string[]) => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set(initial));
  const toggle = (id: string, on: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const chosen = people.filter((p) => picked.has(p.id));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Who can see your next message?"
      icon={Lock}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="solid"
            icon={Lock}
            disabled={chosen.length === 0}
            onClick={() => {
              onChoose(chosen.map((p) => p.id));
              onClose();
            }}
          >
            Use for next message
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="bb-muted m-0 text-[13px]">Only you and the people you tick will see it. Everyone else sees nothing, not even that you sent it.</p>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setPicked(new Set(people.map((p) => p.id)))}>
            Select everyone
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setPicked(new Set())} disabled={picked.size === 0}>
            Clear selection
          </Button>
        </div>
        <ul className="m-0 flex max-h-[320px] list-none flex-col gap-1 overflow-y-auto p-0" aria-label="People">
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
