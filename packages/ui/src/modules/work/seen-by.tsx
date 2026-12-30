"use client";

import { Avatar, type AvatarStackPerson } from "../../display/avatar";
import { cx } from "../../lib/cx";
import { Menu } from "../../overlays/menu";

export interface SeenByProps {
  /** Everyone whose last read message is the one above. */
  people: AvatarStackPerson[];
  className?: string;
}

/** Photos before the "+N" circle. */
const MAX_FACES = 4;

/**
 * Read receipts under a message, as in Messenger: a small round photo for each person who has read up to it, overlapping,
 * at most 4 and then "+3". Pressing them opens the full list. Spec: design/components/standard/ChatMessage.
 */
export function SeenBy({ people, className }: SeenByProps) {
  if (people.length === 0) return null;
  const more = people.length - MAX_FACES;
  return (
    <div className={cx("bb-seen", className)}>
      <Menu
        label="Seen by"
        align="end"
        trigger={
          <button
            type="button"
            className="bb-seen__faces"
            aria-label={`Seen by ${people.map((p) => p.name).join(", ")}`}
            // Taking the focus from the message box folds its formatting row, which moves this out from under the pointer.
            onMouseDown={(e) => e.preventDefault()}
          >
            {people.slice(0, MAX_FACES).map((p, i) => (
              <Avatar key={p.id ?? `${p.name}-${i}`} name={p.name} color={p.color} src={p.src} size="sm" className="bb-seen__face" />
            ))}
            {more > 0 ? <span className="bb-seen__face bb-seen__more">+{more}</span> : null}
          </button>
        }
        items={[
          { kind: "group", id: "title", label: people.length === 1 ? "Seen by 1 person" : `Seen by ${people.length} people` },
          ...people.map((p, i) => ({
            id: p.id ?? `${p.name}-${i}`,
            label: p.name,
            leading: <Avatar name={p.name} color={p.color} src={p.src} size="sm" />,
          })),
        ]}
      />
    </div>
  );
}
