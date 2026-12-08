"use client";

import type { CSSProperties, KeyboardEvent, MouseEvent } from "react";
import { Hand, Headphones, HeadphoneOff, Mic, MicOff, Monitor, Video, VideoOff } from "lucide-react";
import { cx } from "@big-brain/ui";
import type { RoomPerson } from "../lib/people";
import { personLine } from "../lib/people";
import { MediaView } from "./media-view";
import { initials } from "../lib/format";

/*
 * The person card (decision V5, owner reference 3): camera or stream still full
 * bleed in a frosted bezel, the bottom melting into a progressive blur with the
 * name, one line, mic and camera state, and one capsule action.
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
  size: "fan" | "sm" | "tall" | "menu";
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
  return (
    <div className={cx("bb-vc-pc", `bb-vc-pc--${size}`, p.speaking && "is-speaking")} style={style} aria-hidden={hidden || undefined} {...open}>
      <div className="bb-vc-pc__in">
        <div className="bb-vc-pc__media">
          {track ? <MediaView track={track} label={`${p.person.name}'s ${p.liveDevice ? "stream" : "camera"}`} /> : <span className="bb-vc-pc__face" aria-hidden>{initials(p.person.name)}</span>}
        </div>
        {p.liveDevice ? <span className="bb-vc-live">Live</span> : null}
        {p.handUp ? (
          <span className="bb-vc-handchip" title="Hand raised">
            <Hand className="bb-ico" aria-hidden />
            <span className="bb-sr">Hand raised</span>
          </span>
        ) : null}
        <div className="bb-vc-pc__blur" aria-hidden />
        <div className="bb-vc-pc__body">
          <div className="bb-vc-pc__name">
            <b>{name}</b>
          </div>
          <div className="bb-vc-pc__line">
            {p.speaking ? <span className="bb-vc-pc__dot" aria-hidden /> : p.liveDevice ? <Monitor className="bb-ico" aria-hidden /> : null}
            <span>{line}</span>
          </div>
          <div className="bb-vc-pc__foot">
            <span className="bb-vc-pc__stats">
              <span>
                {p.muted ? <MicOff className="bb-ico" aria-hidden /> : <Mic className="bb-ico" aria-hidden />}
                {p.muted ? "Muted" : "Mic on"}
              </span>
              <span>
                {p.cameraDevice ? <Video className="bb-ico" aria-hidden /> : <VideoOff className="bb-ico" aria-hidden />}
                {p.cameraDevice ? "Camera" : "No camera"}
              </span>
              {p.deafened ? (
                <span>
                  <HeadphoneOff className="bb-ico" aria-hidden />
                  Deafened
                </span>
              ) : size === "tall" ? (
                <span>
                  <Headphones className="bb-ico" aria-hidden />
                  Listening
                </span>
              ) : null}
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
        </div>
      </div>
    </div>
  );
}
