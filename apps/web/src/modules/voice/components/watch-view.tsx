"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, Maximize, MessageSquare, Minimize, PanelLeft, PictureInPicture2, Settings, Users } from "lucide-react";
import Link from "next/link";
import { cx } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import type { RoomPerson } from "../lib/people";
import { personLine } from "../lib/people";
import { trackKey } from "../lib/transport";
import { MediaView } from "./media-view";
import { initials } from "../lib/format";
import { PersonFan } from "./person-fan";
import { VoiceControls } from "./voice-controls";
import { useVoice } from "./voice-provider";

const IDLE_MS = 2500;

/*
 * Theater (decisions V1 to V3): the stream takes about 96% of the window, the
 * rail and panel step out to a thin edge on the left, and one dark glass capsule
 * of controls hides after 2.5 seconds without movement (never while focused).
 * Everyone else waits behind a handle at the centre of the right edge.
 */
export function WatchView({ people, onExit }: { people: RoomPerson[]; onExit: () => void }) {
  const { engine, snap } = useVoice();
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLDivElement>(null);
  const [idle, setIdle] = useState(false);
  const [fan, setFan] = useState(false);
  const [full, setFull] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const focusId = snap.watching[0] ?? null;
  const streamer = people.find((p) => p.devices.some((d) => d.deviceId === focusId)) ?? null;
  const device = snap.room?.devices.find((d) => d.deviceId === focusId);
  const track = focusId ? (snap.remote[trackKey(focusId, "screen")] ?? null) : null;
  const others = people.filter((p) => p !== streamer);
  const anotherLive = others.some((p) => p.liveDevice);

  const wake = useCallback(() => {
    setIdle(false);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      // Keyboard focus inside the controls keeps them visible.
      if (root.current?.querySelector(".bb-vc-ov:focus-within")) return;
      setIdle(true);
    }, IDLE_MS);
  }, []);

  useEffect(() => {
    wake();
    return () => clearTimeout(timer.current);
  }, [wake]);

  useEffect(() => {
    const onFull = () => setFull(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", onFull);
    return () => document.removeEventListener("fullscreenchange", onFull);
  }, []);

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void root.current?.requestFullscreen().catch(() => undefined);
  };
  const popOut = () => {
    const el = video.current?.querySelector("video");
    if (el && "requestPictureInPicture" in el) void el.requestPictureInPicture().catch(() => undefined);
  };
  const tracks = (p: RoomPerson) => {
    if (p.liveDevice) return snap.remote[trackKey(p.liveDevice, "screen")] ?? null;
    if (p.cameraDevice) return snap.remote[trackKey(p.cameraDevice, "camera")] ?? null;
    return null;
  };

  return (
    <div
      ref={root}
      className={cx("bb-vc-theater", idle && "is-idle", fan && "is-fan")}
      onPointerMove={wake}
      onPointerDown={wake}
      onKeyDown={(e) => {
        wake();
        if (e.target instanceof HTMLInputElement) return;
        if (e.key === "f" || e.key === "F") toggleFull();
        else if (e.key === "t" || e.key === "T") onExit();
        else if (e.key === "Escape" && !fan && !document.fullscreenElement) onExit();
      }}
      role="region"
      aria-label={streamer ? `${streamer.person.name}'s screen, live` : "Stream"}
    >
      <div className="bb-vc-edge">
        <button type="button" aria-label="Leave theater and show the rail and panel" title="Leave theater (T)" onClick={onExit} />
      </div>
      <div className="bb-vc-watch" ref={video}>
        {track ? <MediaView track={track} label={streamer ? `${streamer.person.name}'s stream` : "Stream"} className="bb-vc-watch__media" /> : <span className="bb-vc-watch__face">{streamer ? initials(streamer.person.name) : ""}</span>}
        <div className="bb-vc-ov bb-vc-ov--tl bb-vc-dglass">
          <span className={cx("bb-vc-face", streamer?.speaking && "is-speaking")} aria-hidden>
            {streamer ? initials(streamer.person.name) : ""}
          </span>
          <span className="bb-vc-who">
            <b>{streamer ? `${streamer.person.name}'s screen` : "Stream"}</b>
            <small>
              {streamer ? personLine(streamer) : ""}
              {device?.sharing ? ` · ${device.sharing.mode === "detail" ? "Text and detail, 1080p" : "Motion, 720p"}` : ""}
            </small>
          </span>
          <span className="bb-vc-live">Live</span>
        </div>
        <div className="bb-vc-ov bb-vc-ov--tr bb-vc-dglass" role="group" aria-label="View">
          <button type="button" className="bb-vc-rb bb-vc-rb--sm" aria-pressed="true" aria-label="Theater, on" title="Theater (T)" onClick={onExit}>
            <PanelLeft className="bb-ico" aria-hidden />
          </button>
          <button type="button" className="bb-vc-rb bb-vc-rb--sm bb-vc-rb--ghost" aria-label="Pop out stream" title="Pop out" onClick={popOut}>
            <PictureInPicture2 className="bb-ico" aria-hidden />
          </button>
          <button type="button" className="bb-vc-rb bb-vc-rb--sm bb-vc-rb--ghost" aria-label={full ? "Leave full screen" : "Full screen"} title="Full screen (F)" onClick={toggleFull}>
            {full ? <Minimize className="bb-ico" aria-hidden /> : <Maximize className="bb-ico" aria-hidden />}
          </button>
        </div>
        <div className="bb-vc-ov bb-vc-ov--bc bb-vc-dglass" role="toolbar" aria-label="Room controls">
          <VoiceControls look="media" showLabels />
          <span className="bb-vc-sep" aria-hidden />
          {snap.room?.conversationId ? (
            <Link className="bb-vc-rb" href={routes.chat(snap.room.conversationId)} aria-label="Show channel chat" title="Channel chat">
              <MessageSquare className="bb-ico" aria-hidden />
            </Link>
          ) : null}
          <Link className="bb-vc-rb" href={routes.settings("voice")} aria-label="Voice and video settings" title="Settings">
            <Settings className="bb-ico" aria-hidden />
          </Link>
        </div>
        <div className="bb-vc-fanscrim" aria-hidden />
        <PersonFan
          people={others}
          tracks={tracks}
          open={fan}
          onClose={() => setFan(false)}
          onPick={(p) => {
            if (p.liveDevice) engine.watch(p.liveDevice);
            setFan(false);
          }}
        />
        {others.length > 0 ? (
          <button type="button" className="bb-vc-handle bb-vc-dglass" aria-expanded={fan} aria-label={fan ? "Fold everyone else away" : `Show everyone else, ${others.length}`} title="Everyone else" onClick={() => setFan((f) => !f)}>
            {anotherLive ? <span className="bb-vc-handle__dot" aria-hidden /> : null}
            {fan ? <ChevronLeft className="bb-ico bb-vc-flip" aria-hidden /> : <Users className="bb-ico" aria-hidden />}
          </button>
        ) : null}
      </div>
    </div>
  );
}
