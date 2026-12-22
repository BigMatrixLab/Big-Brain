"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { cx } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { FloatingDock } from "./floating-dock";
import { SoundElsewhereBanner, VoiceControls } from "./voice-controls";
import { useVoice } from "./voice-provider";

/*
 * The voice dock (decision V6): while connected, on every page. Both themes put it
 * at the foot of the sidebar; phones get a capsule above the tab bar; a collapsed
 * sidebar (rail) gets a floating card.
 */
export function VoiceDock({ placement }: { placement: "panel" | "sidebar" | "phone" | "floating" }) {
  const { engine, snap } = useVoice();
  const [ping, setPing] = useState<number | null>(null);

  useEffect(() => {
    if (snap.phase !== "connected") return;
    const read = () => void engine.stats()?.then((s) => setPing(s.rttMs)).catch(() => undefined);
    read();
    const timer = setInterval(read, 5000);
    return () => clearInterval(timer);
  }, [engine, snap.phase]);

  if (snap.phase === "idle" || !snap.roomId) return null;
  const name = snap.room ? (snap.room.kind === "channel" ? `#${snap.room.name}` : snap.room.name) : "Voice room";
  const state = snap.phase === "connected" ? "Connected" : snap.phase === "joining" ? "Joining" : "Reconnecting";
  const where = {
    panel: "bb-vc-dock",
    sidebar: "bb-vc-dock bb-vc-dock--sidebar hidden md:flex",
    phone: "bb-vc-dock bb-vc-dock--phone md:hidden",
    floating: "bb-vc-dock bb-vc-dock--floating hidden md:flex",
  }[placement];
  const head = (
    <>
      {/* The whole head goes back to the meeting. */}
      <Link href={routes.voice(snap.roomId)} className="bb-vc-dock__head bb-vc-dock__back" aria-label={`${state}, ${name}. Back to the meeting`} title="Back to the meeting">
        <div>
          <b className={cx(snap.phase !== "connected" && "is-waiting")}>
            <span className="bb-vc-bars" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <span role="status">{state}</span>
          </b>
          <small>
            <span className="bb-vc-dock__room">{name}</span>
            {ping !== null && snap.phase === "connected" ? <span> · {ping} ms</span> : null}
          </small>
        </div>
        <ChevronRight className="bb-ico bb-vc-dock__go" aria-hidden />
      </Link>
      {placement !== "phone" ? <SoundElsewhereBanner /> : null}
      <div className="bb-vc-dock__row" role="toolbar" aria-label="Voice controls">
        <VoiceControls look="dock" />
      </div>
    </>
  );
  // Folded sidebar: the card moves around the window and can shrink to a bubble.
  if (placement === "floating") {
    return (
      <FloatingDock
        name={name}
        stateWord={state}
        muted={snap.muted}
        talking={snap.talking && !snap.muted}
        hearing={!!snap.room?.devices.some((d) => d.speaking && d.deviceId !== snap.deviceId)}
        onToggleMute={() => engine.setMuted(!snap.muted)}
        level={() => engine.micLevel()}
        micNode={() => engine.micNode()}
      >
        {head}
      </FloatingDock>
    );
  }
  return (
    <div className={where} role="region" aria-label="Voice connection">
      {head}
    </div>
  );
}
