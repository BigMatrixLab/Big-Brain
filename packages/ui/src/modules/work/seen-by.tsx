"use client";

import { Avatar, type AvatarStackPerson } from "../../display/avatar";
import { cx } from "../../lib/cx";
import { Menu } from "../../overlays/menu";

export interface SeenByProps {
  /** Everyone whose last read message is the one above. */
  people: AvatarStackPerson[];
  /** People who read everything before a secret message and cannot see it: faded, after the others, and named apart. */
  outside?: AvatarStackPerson[];
  className?: string;
}

/** Photos before the "+N" circle. */
const MAX_FACES = 4;

/**
 * Read receipts under a message, as in Messenger: a small round photo for each person who has read up to it, overlapping,
 * at most 4 and then "+3". Pressing them opens the full list. Spec: design/components/standard/ChatMessage.
 */
export function SeenBy({ people, outside = [], className }: SeenByProps) {
  const all = [...people, ...outside];
  if (all.length === 0) return null;
  const more = all.length - MAX_FACES;
  const names = (list: AvatarStackPerson[]) => list.map((p) => p.name).join(", ");
  const label = [people.length ? `Seen by ${names(people)}` : "", outside.length ? `Cannot see this message: ${names(outside)}` : ""].filter(Boolean).join(". ");
  const row = (p: AvatarStackPerson, i: number) => ({
    id: p.id ?? `${p.name}-${i}`,
    label: p.name,
    leading: <Avatar name={p.name} color={p.color} src={p.src} size="sm" />,
  });
  return (
    <div className={cx("bb-seen", className)}>
      <Menu
        label="Seen by"
        align="end"
        trigger={
          <button
            type="button"
            className="bb-seen__faces"
            aria-label={label}
            // Taking the focus from the message box folds its formatting row, which moves this out from under the pointer.
            onMouseDown={(e) => e.preventDefault()}
          >
            {all.slice(0, MAX_FACES).map((p, i) => (
              <Avatar key={p.id ?? `${p.name}-${i}`} name={p.name} color={p.color} src={p.src} size="sm" className={cx("bb-seen__face", i >= people.length && "is-outside")} />
            ))}
            {more > 0 ? <span className="bb-seen__face bb-seen__more">+{more}</span> : null}
          </button>
        }
        items={[
          ...(people.length ? [{ kind: "group" as const, id: "seen", label: people.length === 1 ? "Seen by 1 person" : `Seen by ${people.length} people` }, ...people.map(row)] : []),
          ...(outside.length ? [{ kind: "group" as const, id: "outside", label: "Cannot see this message" }, ...outside.map(row)] : []),
        ]}
      />
    </div>
  );
}
