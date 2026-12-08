"use client";

import { useRef } from "react";
import { LayoutGrid, PictureInPicture2, X } from "lucide-react";
import { WATCH_FULL } from "../lib/plan";
import type { RoomPerson, RoomStream } from "../lib/people";
import { MediaView } from "./media-view";
import { PersonCard } from "./person-card";
import { StreamTile, gridStyle, useCardTrack, useGridFit, useStreamTrack } from "./room-stage";
import { useVoice } from "./voice-provider";

/** One share in view: as large as it fits, never cropped, with whose it is, Live, Pop out and Stop watching. */
function WatchedStream({ s, track }: { s: RoomStream; track: MediaStreamTrack | null }) {
  const { engine } = useVoice();
  const frame = useRef<HTMLDivElement>(null);
  const whose = s.local ? "Your screen" : `${s.person.person.name}'s screen`;
  const popOut = () => {
    const el = frame.current?.querySelector("video");
    if (el && "requestPictureInPicture" in el) void el.requestPictureInPicture().catch(() => undefined);
  };
  return (
    <figure ref={frame} className="bb-vc-ws" aria-label={`${whose}, live`}>
      {track ? <MediaView track={track} label={whose} className="bb-vc-ws__media" /> : <span className="bb-vc-st__wait">{s.local ? "Starting your share" : "Loading the share"}</span>}
      <figcaption className="bb-vc-ws__head">
        <span className="bb-vc-live bb-vc-live--sm">Live</span>
        <b>{whose}</b>
        <small>{s.mode === "detail" ? "Sharp text" : "Smooth motion"}</small>
      </figcaption>
      <span className="bb-vc-ws__tools">
        <button type="button" className="bb-vc-cb bb-vc-cb--sm bb-vc-cb--glass" aria-label={`Pop out ${whose}`} title="Pop out" onClick={popOut}>
          <PictureInPicture2 className="bb-ico" aria-hidden />
        </button>
        <button type="button" className="bb-vc-cb bb-vc-cb--sm bb-vc-cb--glass" aria-label={`Stop watching ${whose}`} title="Stop watching" onClick={() => engine.unwatch(s.deviceId)}>
          <X className="bb-ico" aria-hidden />
        </button>
      </span>
    </figure>
  );
}

/**
 * Watching shares, inside the meeting area: up to two side by side at full quality, sized to the space; below
 * them a strip with everyone else and the other shares (click one to bring it in). Back to grid closes it.
 */
export function StreamStage({ people, streams }: { people: RoomPerson[]; streams: RoomStream[] }) {
  const { engine, snap } = useVoice();
  const streamTrack = useStreamTrack();
  const cardTrack = useCardTrack();
  const box = useRef<HTMLDivElement>(null);
  const inView = snap.watching
    .slice(0, WATCH_FULL)
    .map((id) => streams.find((s) => s.deviceId === id))
    .filter((s): s is RoomStream => !!s);
  const fit = useGridFit(box, inView.length, 12);
  const others = streams.filter((s) => !inView.includes(s));
  return (
    <div className="bb-vc-watching" role="region" aria-label="Watching shares">
      <div ref={box} className="bb-vc-fit">
        <div className="bb-vc-wgrid" style={gridStyle(fit)}>
          {inView.map((s) => (
            <WatchedStream key={s.deviceId} s={s} track={streamTrack(s)} />
          ))}
        </div>
      </div>
      <div className="bb-vc-strip">
        <button type="button" className="bb-vc-strip__back" onClick={() => engine.unwatch()}>
          <LayoutGrid className="bb-ico" aria-hidden />
          Back to grid
        </button>
        <ul className="bb-vc-strip__list" aria-label="Everyone in the meeting">
          {others.map((s) => (
            <li key={`share-${s.deviceId}`}>
              <StreamTile s={s} track={streamTrack(s)} onWatch={() => engine.watch(s.deviceId)} compact />
            </li>
          ))}
          {people.map((p) => (
            <li key={p.person.id}>
              <PersonCard p={p} size="sm" track={cardTrack(p)} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
