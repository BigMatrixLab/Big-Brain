"use client";

import { forwardRef, useCallback, useId, useRef, useState } from "react";
import type { PersonRef } from "@big-brain/types";
import { Avatar, Composer, cx, type ComposerHandle, type ComposerProps, type ComposerSuggestionKey } from "@big-brain/ui";
import { matchMentionPeople, mentionHandleFor } from "./mention-people";

export interface MentionComposerProps extends Omit<ComposerProps, "onMentionQuery" | "suggestionsOpen" | "onSuggestionKey"> {
  /** Who can be mentioned here. Pass the people who can see the place (the project's members, a channel's members). */
  people: readonly PersonRef[];
  /** Left out of the list (the signed-in person). */
  excludeId?: string;
}

/** The plain Composer plus the "@" people list, so every comment box behaves like chat. */
export const MentionComposer = forwardRef<ComposerHandle, MentionComposerProps>(function MentionComposer({ people, excludeId, className, ...rest }, ref) {
  const listId = useId();
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const shown = query === null ? [] : matchMentionPeople(people, query, excludeId);
  const open = shown.length > 0;
  // The handle lives in the text, so the ref the caller gave is the one that completes it.
  const handle = useRef<ComposerHandle | null>(null);
  const setRef = useCallback(
    (value: ComposerHandle | null) => {
      handle.current = value;
      if (typeof ref === "function") ref(value);
      else if (ref) ref.current = value;
    },
    [ref],
  );

  const pick = (person: PersonRef | undefined) => {
    if (!person) return;
    handle.current?.completeMention(mentionHandleFor(person.name));
    setQuery(null);
  };
  const onKey = (key: ComposerSuggestionKey) => {
    if (key === "ArrowDown") setActive((a) => (a + 1) % shown.length);
    else if (key === "ArrowUp") setActive((a) => (a - 1 + shown.length) % shown.length);
    else if (key === "Escape") setQuery(null);
    else pick(shown[active]);
  };

  return (
    <div className={cx("relative", className)}>
      {open ? (
        <div id={listId} className="bb-menu absolute bottom-full left-2 z-30 mb-1 max-h-[45dvh] max-w-[calc(100%-16px)] overflow-y-auto" role="listbox" aria-label="People to mention">
          {shown.map((p, i) => (
            <button
              key={p.id}
              type="button"
              role="option"
              aria-selected={i === active}
              tabIndex={-1}
              className={cx("bb-menu__item", i === active && "is-active")}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(p)}
            >
              <Avatar name={p.name} src={p.avatarUrl} color={p.role.color} size="sm" />
              <span className="bb-menu__text">
                {p.name}
                <small>{p.role.name}</small>
              </span>
            </button>
          ))}
        </div>
      ) : null}
      <Composer
        {...rest}
        ref={setRef}
        hideMentionButton
        onMentionQuery={(q) => {
          setQuery(q);
          setActive(0);
        }}
        suggestionsOpen={open}
        onSuggestionKey={onKey}
      />
    </div>
  );
});
