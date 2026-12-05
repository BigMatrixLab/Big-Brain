import { SmilePlus } from "lucide-react";
import { cx } from "../../lib/cx";
import type { ChatReaction } from "./chat-message-types";

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export interface ChatReactionsProps {
  messageId: string;
  reactions: ChatReaction[];
  onToggleReaction?: (messageId: string, emoji: string) => void;
  /** Opens the emoji picker for this message. */
  onAddReaction?: (messageId: string) => void;
}

/** The reaction chips under a message, yours in ink, with the add-reaction button last. */
export function ChatReactions({ messageId, reactions, onToggleReaction, onAddReaction }: ChatReactionsProps) {
  return (
    <div className="bb-reactions flex-wrap">
      {reactions.map((r) => {
        const people = [...(r.names ?? []), ...(r.mine ? ["you"] : [])];
        const who = people.length > 0 ? joinNames(people) : undefined;
        return (
          <button
            key={r.emoji}
            type="button"
            className={cx("bb-reaction", r.mine && "is-mine")}
            aria-pressed={r.mine}
            aria-label={`${r.emoji} ${r.count} ${r.count === 1 ? "reaction" : "reactions"}${r.mine ? ", including yours" : ""}`}
            title={who ? `${who} reacted with ${r.emoji}` : undefined}
            disabled={!onToggleReaction}
            onClick={() => onToggleReaction?.(messageId, r.emoji)}
          >
            <span aria-hidden>{r.emoji}</span>
            <span aria-hidden>{r.count}</span>
          </button>
        );
      })}
      {onAddReaction && (
        <button
          type="button"
          className="bb-reaction"
          aria-label="Add reaction"
          title="Add reaction"
          onClick={() => onAddReaction(messageId)}
        >
          <SmilePlus className="bb-ico" aria-hidden />
        </button>
      )}
    </div>
  );
}
