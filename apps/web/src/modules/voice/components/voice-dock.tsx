"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { cx } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { SoundElsewhereBanner, VoiceControls } from "./voice-controls";
import { useVoice } from "./voice-provider";

/*
 * The voice dock (decision V6): while connected, on every page. Standard puts it
 * at the foot of the context panel; FUI at the foot of the sidebar; phones get a
 * capsule above the tab bar; a collapsed panel gets a floating card.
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
    sidebar: "bb-vc-dock bb-vc-dock--sidebar hidden md:flex standard:hidden",
    phone: "bb-vc-dock bb-vc-dock--phone md:hidden",
    floating: "bb-vc-dock bb-vc-dock--floating hidden md:flex",
  }[placement];
  return (
    <div className={where} role="region" aria-label="Voice connection">
      <div className="bb-vc-dock__head">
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
            <Link href={routes.voice(snap.roomId)} className="bb-vc-dock__room">
              {name}
            </Link>
            {ping !== null && snap.phase === "connected" ? <span> · {ping} ms</span> : null}
          </small>
        </div>
      </div>
      {placement !== "phone" ? <SoundElsewhereBanner /> : null}
      <div className="bb-vc-dock__row" role="toolbar" aria-label="Voice controls">
        <VoiceControls look="dock" />
      </div>
    </div>
  );
}
