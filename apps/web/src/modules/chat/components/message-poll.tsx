"use client";

import { useEffect, useState } from "react";
import { BarChart3, CircleCheck, Lock } from "lucide-react";
import type { ChatPollView } from "@big-brain/types";
import { formatDate, formatTime } from "@big-brain/shared";
import { Button, cx } from "@big-brain/ui";

export interface MessagePollProps {
  poll: ChatPollView;
  /** The viewer started this poll. */
  own: boolean;
  /** The message is delivered, so votes can be sent. */
  settled: boolean;
  onVote: (options: number[]) => void;
  onClose: () => void;
}

/** "Closes Thu 10 Dec 2026, 4:30 PM", "Ended by the author", "Closed Thu 10 Dec 2026". */
function closingLine(poll: ChatPollView, closedNow: boolean): string {
  if (poll.closedAt) return "Ended by the person who started it";
  if (poll.closesAt) return closedNow ? `Closed ${formatDate(poll.closesAt)}, ${formatTime(poll.closesAt)}` : `Closes ${formatDate(poll.closesAt)}, ${formatTime(poll.closesAt)}`;
  return "Open until the person who started it ends it";
}

/** A poll under its message: each option is a button with a result bar; picking sends your vote at once. */
export function MessagePoll({ poll, own, settled, onVote, onClose }: MessagePollProps) {
  // A timed poll closes while the page is open, so check the clock once a second near the end.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (poll.closed || !poll.closesAt) return;
    const left = Date.parse(poll.closesAt) - Date.now();
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(Math.max(left, 0) + 500, 2 ** 31 - 1));
    return () => window.clearTimeout(timer);
  }, [poll.closed, poll.closesAt]);
  const closed = poll.closed || (poll.closesAt !== null && Date.parse(poll.closesAt) <= now);
  const picked = poll.options.flatMap((o, i) => (o.mine ? [i] : []));

  const choose = (index: number) => {
    if (closed || !settled) return;
    if (poll.multiple) onVote(picked.includes(index) ? picked.filter((i) => i !== index) : [...picked, index]);
    else onVote(picked.includes(index) ? [] : [index]);
  };

  return (
    <div className="pb-1 pl-16 pr-3 max-md:pl-12">
      <div role="group" aria-label={`Poll: ${poll.question}`} className="flex max-w-[420px] flex-col gap-2 rounded-card border border-separator bg-surface p-3">
        <p className="type-ui m-0 flex items-start gap-2 font-semibold text-text">
          <BarChart3 className="bb-ico mt-0.5 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">{poll.question}</span>
        </p>
        <p className="bb-muted m-0 text-[12px]">{poll.multiple ? "Pick one or more" : "Pick one"}</p>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {poll.options.map((option, i) => {
            const share = poll.totalVoters === 0 ? 0 : Math.round((option.votes / poll.totalVoters) * 100);
            return (
              <li key={i}>
                <button
                  type="button"
                  role={poll.multiple ? "checkbox" : "radio"}
                  aria-checked={option.mine}
                  disabled={closed || !settled}
                  onClick={() => choose(i)}
                  className={cx(
                    "relative flex min-h-11 w-full cursor-pointer items-center gap-2 overflow-hidden rounded-control border bg-transparent px-3 py-2 text-left focus-visible:shadow-focus focus-visible:outline-none disabled:cursor-default",
                    option.mine ? "border-accent" : "border-separator",
                  )}
                >
                  <span aria-hidden className="absolute inset-y-0 left-0 bg-accent-soft transition-[width]" style={{ width: `${share}%` }} />
                  <span className="relative flex min-w-0 flex-1 items-center gap-2">
                    {option.mine ? <CircleCheck className="bb-ico shrink-0 text-accent-text" aria-hidden /> : null}
                    <span className="min-w-0 break-words text-[14px] text-text">{option.text}</span>
                  </span>
                  <span className="relative shrink-0 text-[13px] tabular-nums text-text-muted">
                    {option.votes} · {share}%
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="bb-muted inline-flex items-center gap-1.5 text-[12px]">
            {closed ? <Lock className="bb-ico" aria-hidden /> : null}
            {poll.totalVoters === 1 ? "1 person voted" : `${poll.totalVoters} people voted`} · {closingLine(poll, closed)}
          </span>
          {own && !closed && settled ? (
            <Button size="sm" variant="secondary" onClick={onClose}>
              End poll
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
