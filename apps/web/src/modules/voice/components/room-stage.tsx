"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type RefObject } from "react";
import { Play, Timer, Volume2 } from "lucide-react";
import { cx } from "@big-brain/ui";
import { useViewer } from "@/shared/session/viewer";
import { fitGrid, type GridFit } from "../lib/grid-fit";
import { canMovePeople, personDragProps } from "../lib/person-drag";
import { cardKey, deviceCards, mainSpeaker, type RoomPerson, type RoomStream } from "../lib/people";
import { setPrefs, useVoicePrefs } from "../lib/prefs";
import { trackKey } from "../lib/transport";
import { Face } from "./face";
import { MediaView, useFrameQuality } from "./media-view";
import { elapsed } from "../lib/format";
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

/** A person's camera, from what the engine pulled (the viewer's own from the local stream). Shares have tiles of their own. */
export function useCardTrack() {
  const { snap } = useVoice();
  return (p: RoomPerson): MediaStreamTrack | null => {
    // Your own camera plays from this device's capture; your other device's camera is never pulled here.
    if (p.isMe) return p.devices.some((d) => d.deviceId === snap.deviceId) ? (snap.camera?.getVideoTracks()[0] ?? null) : null;
    if (p.cameraDevice) return snap.remote[trackKey(p.cameraDevice, "camera")] ?? null;
    return null;
  };
}

/** A share's picture: this device's own capture, or the track pulled from the SFU (a preview, or full while watched). */
export function useStreamTrack() {
  const { snap } = useVoice();
  return (s: RoomStream): MediaStreamTrack | null => (s.local ? (snap.screen?.getVideoTracks()[0] ?? null) : (snap.remote[trackKey(s.deviceId, "screen")] ?? null));
}

/** Keeps a grid's tiles as large as the element allows, as it resizes (the chat opening, the window, full screen). */
export function useGridFit(ref: RefObject<HTMLElement | null>, count: number, gap = 8): GridFit {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const s = getComputedStyle(el);
      const width = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
      const height = el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
      setSize((cur) => (cur.width === width && cur.height === height ? cur : { width, height }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return fitGrid(count, size.width, size.height, gap);
}

export function gridStyle(fit: GridFit): CSSProperties {
  return fit.width > 0 ? { gridTemplateColumns: `repeat(${fit.cols}, ${fit.width}px)`, gridAutoRows: `${fit.height}px` } : {};
}

function openMenu(set: (m: MenuState) => void, p: RoomPerson) {
  return (e: MouseEvent | { currentTarget: EventTarget }) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    set({ p, at: { x: rect.right + 8, y: rect.top } });
  };
}

/** A screen share as a tile: the picture fills it, with whose it is, its quality (1080p, 720p) and Watch. */
export function StreamTile({ s, track, onWatch, compact = false }: { s: RoomStream; track: MediaStreamTrack | null; onWatch: () => void; compact?: boolean }) {
  const whose = s.local ? "Your screen" : `${s.person.person.name}'s screen`;
  const [quality, onSize] = useFrameQuality();
  return (
    <div className={cx("bb-vc-st", compact && "is-compact")} role="button" tabIndex={0} aria-label={`${whose}, live${quality ? ` at ${quality}` : ""}. Watch`} onClick={onWatch} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onWatch())}>
      {track ? <MediaView track={track} label={whose} className="bb-vc-st__media" onFrameSize={onSize} /> : <span className="bb-vc-st__wait">{s.local ? "Starting your share" : "Loading the share"}</span>}
      {track && quality ? <span className="bb-vc-q bb-vc-st__live">{quality}</span> : null}
      <span className="bb-vc-pc__tag">
        <b>{whose}</b>
      </span>
      {compact ? null : (
        <span className="bb-vc-st__watch" aria-hidden>
          <Play className="bb-ico" />
          Watch
        </span>
      )}
    </div>
  );
}

/**
 * One card per device, as in Google Meet (see deviceCards), each with that device's share in it. `skip`: shares
 * already on the stage (being watched) stay out of the cards.
 */
export function cardsFor(people: RoomPerson[], streams: RoomStream[], skip: readonly string[] = []) {
  return deviceCards(people).map((p) => {
    const theirs = streams.filter((s) => p.devices.some((d) => d.deviceId === s.deviceId) && !skip.includes(s.deviceId));
    return { p, share: theirs[0] ?? null, extra: theirs.slice(1) };
  });
}

/** A card for each person, or each device when someone joined from several; a device's share shows in its card. */
export function PeopleTiles({ people, streams, skip, onMenu }: { people: RoomPerson[]; streams: RoomStream[]; skip?: readonly string[]; onMenu?: (p: RoomPerson) => (e: MouseEvent | { currentTarget: EventTarget }) => void }) {
  const { engine, snap } = useVoice();
  const { viewer } = useViewer();
  const trackOf = useCardTrack();
  const streamTrack = useStreamTrack();
  const movable = canMovePeople(viewer.level) && snap.room?.kind === "lounge" && !!snap.roomId;
  return (
    <>
      {cardsFor(people, streams, skip).flatMap(({ p, share, extra }) => [
        <li key={cardKey(p)}>
          <PersonCard
            p={p}
            size="sm"
            track={trackOf(p)}
            share={share ? { track: streamTrack(share), local: share.local, onWatch: () => engine.watch(share.deviceId) } : undefined}
            onOpen={onMenu?.(p)}
            drag={personDragProps(movable && !p.isMe, { userId: p.person.id, name: p.person.name, fromRoomId: snap.roomId ?? "" })}
          />
        </li>,
        ...extra.map((s) => (
          <li key={`share-${s.deviceId}`}>
            <StreamTile s={s} track={streamTrack(s)} onWatch={() => engine.watch(s.deviceId)} />
          </li>
        )),
      ])}
    </>
  );
}

/**
 * Grid view: everyone as same-size cards, a person's screen share in their own card, as in Discord. The layout
 * picks the column count that makes the tiles largest for the stage's shape.
 */
export function VoiceGrid({ people, streams, canModerate }: { people: RoomPerson[]; streams: RoomStream[]; canModerate: boolean }) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const tiles = cardsFor(people, streams).reduce((n, c) => n + 1 + c.extra.length, 0);
  const fit = useGridFit(box, tiles);
  return (
    <div ref={box} className="bb-vc-fit">
      <ul className="bb-vc-grid" aria-label="In the meeting" style={gridStyle(fit)}>
        <PeopleTiles people={people} streams={streams} onMenu={(p) => openMenu(setMenu, p)} />
      </ul>
      {menu ? <PersonMenu p={menu.p} at={menu.at} canModerate={canModerate} onClose={() => setMenu(null)} /> : null}
    </div>
  );
}

/**
 * The meeting layout for camera calls (decision V4, owner reference 2): the
 * speaker in one large frame with a Speaking tag and the call timer, the others
 * down its right edge and a call volume slider. The controls are the meeting's own bar, under the stage.
 */
export function MeetingLayout({ people, canModerate }: { people: RoomPerson[]; canModerate: boolean }) {
  const { engine, snap } = useVoice();
  const prefs = useVoicePrefs();
  const trackOf = useCardTrack();
  const now = useNow(1000);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const main = mainSpeaker(people, snap.room?.guest?.spotlightId);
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
      {mainTrack ? <MediaView track={mainTrack} label={main ? `${main.person.name}'s camera` : "Camera"} className="bb-vc-meet__media" mirror={main?.isMe} /> : main ? <Face className="bb-vc-meet__face" name={main.person.name} src={main.person.avatarUrl} /> : <span className="bb-vc-meet__face" />}
      {main ? (
        <div className="bb-vc-ov bb-vc-ov--tl bb-vc-dglass">
          <Face className={`bb-vc-face${main.speaking ? " is-speaking" : ""}`} name={main.person.name} src={main.person.avatarUrl} />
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
        {deviceCards(rest).map((p) => (
          <li key={cardKey(p)}>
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
      {menu ? <PersonMenu p={menu.p} at={menu.at} canModerate={canModerate} onClose={() => setMenu(null)} /> : null}
    </div>
  );
}
