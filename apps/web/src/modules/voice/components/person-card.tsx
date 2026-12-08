"use client";

import type { CSSProperties, KeyboardEvent, MouseEvent } from "react";
import { Hand, HeadphoneOff, MicOff, Monitor } from "lucide-react";
import { cx } from "@big-brain/ui";
import type { RoomPerson } from "../lib/people";
import { personLine } from "../lib/people";
import { MediaView } from "./media-view";
import { initials } from "../lib/format";

/** A soft colour per person, the same on every device, so tiles tell people apart at a glance. */
export function personHue(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

/*
 * A person in the meeting, Discord style: a flat rounded tile tinted with the person's colour, their photo or
 * initials in a circle in the middle, and a name tag at the bottom left with the mic-off, deafened or hand icon.
 * A camera fills the tile edge to edge. Speaking draws a green outline.
 */
export function PersonCard({
  p,
  track,
  size,
  action,
  onAction,
  onOpen,
  style,
  hidden = false,
  tabIndex,
}: {
  p: RoomPerson;
  track?: MediaStreamTrack | null;
  size: "sm" | "menu";
  action?: string;
  onAction?: () => void;
  onOpen?: (event: MouseEvent | KeyboardEvent) => void;
  style?: CSSProperties;
  hidden?: boolean;
  tabIndex?: number;
}) {
  const name = p.isMe ? `${p.person.name} (you)` : p.person.name;
  const line = personLine(p);
  const open = onOpen
    ? {
        role: "button" as const,
        tabIndex: tabIndex ?? 0,
        "aria-label": `${name}, ${line}`,
        onClick: onOpen,
        onKeyDown: (e: KeyboardEvent) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen(e);
          }
        },
      }
    : {};
  const tint = { "--pc-hue": personHue(p.person.id), ...style } as CSSProperties;
  return (
    <div className={cx("bb-vc-pc", `bb-vc-pc--${size}`, p.speaking && "is-speaking", track && "has-media")} style={tint} aria-hidden={hidden || undefined} {...open}>
      {track ? (
        <MediaView track={track} label={`${p.person.name}'s camera`} className="bb-vc-pc__media" mirror={p.isMe} />
      ) : (
        <span className="bb-vc-pc__avatar" aria-hidden>
          {p.person.avatarUrl ? <img src={p.person.avatarUrl} alt="" /> : initials(p.person.name)}
        </span>
      )}
      {p.handUp ? (
        <span className="bb-vc-handchip" title="Hand raised">
          <Hand className="bb-ico" aria-hidden />
          <span className="bb-sr">Hand raised</span>
        </span>
      ) : null}
      <span className="bb-vc-pc__tag">
        {p.deafened ? <HeadphoneOff className="bb-ico bb-vc-pc__off" aria-label="Deafened" /> : p.muted ? <MicOff className="bb-ico bb-vc-pc__off" aria-label="Muted" /> : null}
        {p.liveDevice && !track ? <Monitor className="bb-ico" aria-label="Sharing screen" /> : null}
        <b>{name}</b>
      </span>
      {action && onAction ? (
        <button
          type="button"
          className="bb-vc-pc__act"
          tabIndex={tabIndex}
          onClick={(e) => {
            e.stopPropagation();
            onAction();
          }}
        >
          {action}
        </button>
      ) : null}
    </div>
  );
}
