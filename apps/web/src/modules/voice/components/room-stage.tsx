"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { Maximize, Mic, MicOff, Settings, Timer, Video, VideoOff, Volume2, LogOut } from "lucide-react";
import Link from "next/link";
import { routes } from "@/shared/nav/routes";
import { mainSpeaker, type RoomPerson } from "../lib/people";
import { setPrefs, useVoicePrefs } from "../lib/prefs";
import { trackKey } from "../lib/transport";
import { MediaView } from "./media-view";
import { elapsed, initials } from "../lib/format";
import { PersonCard } from "./person-card";
import { PersonMenu } from "./person-menu";
import { useVoice } from "./voice-provider";

interface MenuState {
  p: RoomPerson;
  at: { x: number; y: number };
}

function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

/** A camera or stream preview for a person, from what the engine pulled (the viewer's own camera from the local stream). */
function useCardTrack() {
  const { snap } = useVoice();
  return (p: RoomPerson): MediaStreamTrack | null => {
    if (p.isMe) return snap.camera?.getVideoTracks()[0] ?? snap.screen?.getVideoTracks()[0] ?? null;
    if (p.liveDevice) return snap.remote[trackKey(p.liveDevice, "screen")] ?? null;
    if (p.cameraDevice) return snap.remote[trackKey(p.cameraDevice, "camera")] ?? null;
    return null;
  };
}

function openMenu(set: (m: MenuState) => void, p: RoomPerson) {
  return (e: MouseEvent | { currentTarget: EventTarget }) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    set({ p, at: { x: rect.right + 8, y: rect.top } });
  };
}

/**
 * Voice only: everyone as person cards; live streams show their 2 fps preview
 * and a Watch capsule that opens the theater.
 */
export function VoiceGrid({ people, canModerate }: { people: RoomPerson[]; canModerate: boolean }) {
  const { engine } = useVoice();
  const trackOf = useCardTrack();
  const [menu, setMenu] = useState<MenuState | null>(null);
  return (
    <>
      <ul className="bb-vc-grid" aria-label="In the room">
        {people.map((p) => (
          <li key={p.person.id}>
            <PersonCard
              p={p}
              size="sm"
              track={trackOf(p)}
              action={p.liveDevice && !p.isMe ? "Watch" : undefined}
              onAction={() => p.liveDevice && engine.watch(p.liveDevice)}
              onOpen={openMenu(setMenu, p)}
            />
          </li>
        ))}
      </ul>
      {menu ? <PersonMenu p={menu.p} at={menu.at} canModerate={canModerate} onClose={() => setMenu(null)} /> : null}
    </>
  );
}

/**
 * The meeting layout for camera calls (decision V4, owner reference 2): the
 * speaker in one large frame with a Speaking tag and the call timer, the others
 * down its right edge, a call volume slider and round controls inside the video.
 */
export function MeetingLayout({ people, canModerate }: { people: RoomPerson[]; canModerate: boolean }) {
  const { engine, snap } = useVoice();
  const prefs = useVoicePrefs();
  const trackOf = useCardTrack();
  const now = useNow(1000);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const main = mainSpeaker(people);
  const rest = people.filter((p) => p !== main);
  const mainTrack = main ? trackOf(main) : null;
  const mainCamera = main?.cameraDevice && !main.isMe ? main.cameraDevice : null;

  useEffect(() => {
    engine.setFocusCamera(mainCamera);
  }, [engine, mainCamera]);
  useEffect(() => () => engine.setFocusCamera(null), [engine]);

  const name = snap.room?.kind === "channel" ? `#${snap.room.name}` : (snap.room?.name ?? "the room");
  return (
    <div className="bb-vc-meet" role="region" aria-label={`Call in ${name}${main?.speaking ? `, ${main.person.name} speaking` : ""}`}>
      {mainTrack ? <MediaView track={mainTrack} label={main ? `${main.person.name}'s camera` : "Camera"} className="bb-vc-meet__media" mirror={main?.isMe} /> : <span className="bb-vc-meet__face">{main ? initials(main.person.name) : ""}</span>}
      {main ? (
        <div className="bb-vc-ov bb-vc-ov--tl bb-vc-dglass">
          <span className={`bb-vc-face${main.speaking ? " is-speaking" : ""}`} aria-hidden>
            {initials(main.person.name)}
          </span>
          <span className="bb-vc-who">
            <small>{main.speaking ? <span className="bb-vc-word bb-vc-word--speak">Speaking</span> : main.muted ? "Muted" : "In the call"}</small>
            <b>{main.person.name}</b>
          </span>
        </div>
      ) : null}
      <div className="bb-vc-mtimer bb-vc-dglass" role="timer" aria-label={`Call time ${elapsed(snap.room?.startedAt ?? null, now)}`}>
        <Timer className="bb-ico" aria-hidden />
        {elapsed(snap.room?.startedAt ?? null, now)}
      </div>
      <ul className="bb-vc-mcol" aria-label="Others in the call">
        {rest.map((p) => (
          <li key={p.person.id}>
            <PersonCard p={p} size="sm" track={trackOf(p)} onOpen={openMenu(setMenu, p)} />
          </li>
        ))}
      </ul>
      <div className="bb-vc-mvol bb-vc-dglass">
        <input
          type="range"
          className="bb-vc-mvol__track"
          min={0}
          max={100}
          step={5}
          value={prefs.callVolume}
          aria-label="Call volume"
          aria-valuetext={`${prefs.callVolume} percent`}
          onChange={(e) => setPrefs({ callVolume: Number(e.target.value) })}
        />
        <Volume2 className="bb-ico" aria-hidden />
      </div>
      <div className="bb-vc-mbar" role="toolbar" aria-label="Call controls">
        <button type="button" className="bb-vc-rb bb-vc-dglass" aria-label="Full screen" title="Full screen (F)" onClick={(e) => void (e.currentTarget.closest(".bb-vc-meet") as HTMLElement | null)?.requestFullscreen().catch(() => undefined)}>
          <Maximize className="bb-ico" aria-hidden />
        </button>
        <button type="button" className="bb-vc-rb bb-vc-dglass" aria-pressed={snap.muted} aria-label={snap.muted ? "Unmute microphone" : "Mute microphone"} title="Mute (Ctrl Shift M)" onClick={() => engine.setMuted(!snap.muted)}>
          {snap.muted ? <MicOff className="bb-ico" aria-hidden /> : <Mic className="bb-ico" aria-hidden />}
        </button>
        <button type="button" className="bb-vc-pill bb-vc-pill--leave" onClick={() => void engine.leave()}>
          <LogOut className="bb-ico" aria-hidden />
          Leave call
        </button>
        <button type="button" className="bb-vc-rb bb-vc-dglass" aria-pressed={!!snap.camera} aria-label={snap.camera ? "Turn camera off" : "Turn camera on"} title="Camera" onClick={() => void engine.setCamera(!snap.camera).catch(() => undefined)}>
          {snap.camera ? <Video className="bb-ico" aria-hidden /> : <VideoOff className="bb-ico" aria-hidden />}
        </button>
        <Link className="bb-vc-rb bb-vc-dglass" href={routes.settings("voice")} aria-label="Voice and video settings" title="Settings">
          <Settings className="bb-ico" aria-hidden />
        </Link>
      </div>
      {menu ? <PersonMenu p={menu.p} at={menu.at} canModerate={canModerate} onClose={() => setMenu(null)} /> : null}
    </div>
  );
}
