"use client";

import { useRef } from "react";
import { PictureInPicture2, X } from "lucide-react";
import { WATCH_FULL } from "../lib/plan";
import type { RoomPerson, RoomStream } from "../lib/people";
import { MediaView, useFrameQuality } from "./media-view";
import { PeopleNotch } from "./person-fan";
import { gridStyle, useGridFit, useStreamTrack } from "./room-stage";
import { useVoice } from "./voice-provider";

/** One share in view: as large as it fits, never cropped, with whose it is, Live, Pop out and Stop watching. */
function WatchedStream({ s, track }: { s: RoomStream; track: MediaStreamTrack | null }) {
  const { engine } = useVoice();
  const frame = useRef<HTMLDivElement>(null);
  const whose = s.local ? "Your screen" : `${s.person.person.name}'s screen`;
  const [quality, onSize] = useFrameQuality();
  const popOut = () => {
    const el = frame.current?.querySelector("video");
    if (el && "requestPictureInPicture" in el) void el.requestPictureInPicture().catch(() => undefined);
  };
  return (
    <figure ref={frame} className="bb-vc-ws" aria-label={`${whose}, live`}>
      {track ? <MediaView track={track} label={whose} className="bb-vc-ws__media" onFrameSize={onSize} /> : <span className="bb-vc-st__wait">{s.local ? "Starting your share" : "Loading the share"}</span>}
      {/* Only the quality it plays at (1080p, 720p) on frosted glass; whose it is and how it is tuned are read out, not shown. */}
      {track && quality ? (
        <figcaption className="bb-vc-ws__head">
          {quality}
          <span className="bb-sr">
            , {whose}, {s.mode === "detail" ? "sharp text" : "smooth motion"}
          </span>
        </figcaption>
      ) : null}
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
 * Watching shares, inside the meeting area: up to two side by side, as large as the stage allows. Everyone else is
 * behind the notch on the right edge (PeopleNotch); Back to grid is in it.
 */
export function StreamStage({ people, streams }: { people: RoomPerson[]; streams: RoomStream[] }) {
  const { snap } = useVoice();
  const streamTrack = useStreamTrack();
  const box = useRef<HTMLDivElement>(null);
  const inView = snap.watching
    .slice(0, WATCH_FULL)
    .map((id) => streams.find((s) => s.deviceId === id))
    .filter((s): s is RoomStream => !!s);
  const fit = useGridFit(box, inView.length, 12);
  return (
    <div className="bb-vc-watching" role="region" aria-label="Watching shares">
      <div ref={box} className="bb-vc-fit">
        <div className="bb-vc-wgrid" style={gridStyle(fit)}>
          {inView.map((s) => (
            <WatchedStream key={s.deviceId} s={s} track={streamTrack(s)} />
          ))}
        </div>
      </div>
      <PeopleNotch people={people} streams={streams} skip={inView.map((s) => s.deviceId)} />
    </div>
  );
}