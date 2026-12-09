"use client";

import type { CSSProperties, KeyboardEvent, MouseEvent } from "react";
import { Ellipsis, Hand, HeadphoneOff, MicOff, Monitor, Play } from "lucide-react";
import { cx } from "@big-brain/ui";
import type { RoomPerson } from "../lib/people";
import { personLine } from "../lib/people";
import { Face } from "./face";
import { MediaView, useFrameQuality } from "./media-view";

/** A soft colour per person, the same on every device, so tiles tell people apart at a glance. */
export function personHue(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

/** The person's screen share, shown in their own card. */
export interface CardShare {
  track: MediaStreamTrack | null;
  /** Shared from this device: the local capture plays, nothing to load. */
  local: boolean;
  onWatch: () => void;
}

/*
 * A person in the meeting, Discord style: a flat rounded tile tinted with the person's colour, their photo or
 * initials in a circle in the middle, and a name tag at the bottom left with the mic-off, deafened or hand icon.
 * A camera fills the tile edge to edge. While they share their screen, the share fills their own card (with their
 * camera small in the corner) and a click watches it; their menu is behind the "…" in the corner then.
 * Speaking draws a green outline.
 */
export function PersonCard({
  p,
  track,
  size,
  share,
  onOpen,
  style,
  hidden = false,
  tabIndex,
  drag,
}: {
  p: RoomPerson;
  track?: MediaStreamTrack | null;
  size: "sm" | "menu" | "fan";
  share?: CardShare;
  onOpen?: (event: MouseEvent | KeyboardEvent) => void;
  style?: CSSProperties;
  hidden?: boolean;
  tabIndex?: number;
  /** Admins and Superadmins: drag the card onto another meeting room in the sidebar to move the person. */
  drag?: Record<string, unknown>;
}) {
  // A card for one of several devices says which: "Nadia Karim · Phone".
  const name = `${p.person.name}${p.isMe ? " (you)" : ""}${p.device ? ` · ${p.device.label}` : ""}`;
  const line = personLine(p);
  const press = share ? share.onWatch : onOpen;
  const open = press
    ? {
        role: "button" as const,
        tabIndex: tabIndex ?? 0,
        "aria-label": share ? `${name}, sharing ${p.isMe && share.local ? "your" : "their"} screen. Watch` : `${name}, ${line}`,
        onClick: press,
        onKeyDown: (e: KeyboardEvent) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            press(e);
          }
        },
        onContextMenu: share && onOpen ? (e: MouseEvent) => (e.preventDefault(), onOpen(e)) : undefined,
      }
    : {};
  const tint = { "--pc-hue": personHue(p.person.id), ...style } as CSSProperties;
  // The share's quality (1080p, 720p) where the Live tag was; the sidebar still says Live.
  const [quality, onShareSize] = useFrameQuality();
  return (
    <div className={cx("bb-vc-pc", `bb-vc-pc--${size}`, p.speaking && "is-speaking", (track || share) && "has-media", share && "has-share")} style={tint} aria-hidden={hidden || undefined} {...open} {...drag}>
      {share ? (
        <>
          {share.track ? <MediaView track={share.track} label={`${p.person.name}'s screen`} className="bb-vc-pc__screen" onFrameSize={onShareSize} /> : <span className="bb-vc-st__wait">{share.local ? "Starting your share" : "Loading the share"}</span>}
          {track ? <MediaView track={track} label={`${p.person.name}'s camera`} className="bb-vc-pc__pip" mirror={p.isMe} /> : null}
          {share.track && quality ? <span className="bb-vc-q bb-vc-st__live">{quality}</span> : null}
          <span className="bb-vc-st__watch" aria-hidden>
            <Play className="bb-ico" />
            Watch
          </span>
          {onOpen ? (
            <button
              type="button"
              className="bb-vc-cb bb-vc-cb--sm bb-vc-cb--glass bb-vc-pc__more"
              aria-label={`More for ${p.person.name}`}
              title="More"
              tabIndex={tabIndex}
              onClick={(e) => {
                e.stopPropagation();
                onOpen(e);
              }}
            >
              <Ellipsis className="bb-ico" aria-hidden />
            </button>
          ) : null}
        </>
      ) : track ? (
        <MediaView track={track} label={`${p.person.name}'s camera`} className="bb-vc-pc__media" mirror={p.isMe} />
      ) : (
        <Face className="bb-vc-pc__avatar" name={p.person.name} src={p.person.avatarUrl} />
      )}
      {p.handUp ? (
        <span className="bb-vc-handchip" title="Hand raised">
          <Hand className="bb-ico" aria-hidden />
          <span className="bb-sr">Hand raised</span>
        </span>
      ) : null}
      <span className="bb-vc-pc__tag">
        {p.deafened ? <HeadphoneOff className="bb-ico bb-vc-pc__off" aria-label="Deafened" /> : p.muted ? <MicOff className="bb-ico bb-vc-pc__off" aria-label="Muted" /> : null}
        {p.liveDevice && !share ? <Monitor className="bb-ico" aria-label="Sharing screen" /> : null}
        <b>{name}</b>
      </span>
    </div>
  );
}
