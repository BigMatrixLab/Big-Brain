"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, FolderKanban, Hash, Volume2, X } from "lucide-react";
import type { VoiceRoomSummary } from "@big-brain/types";
import { Button, cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageError } from "@/shell/states";
import { roomPeople, roomStreams, type RoomPerson } from "../lib/people";
import { posterPhase } from "../lib/poster";
import { Face } from "./face";
import { CallBar, FullScreenButton, type CallPanel, type CallView } from "./call-bar";
import { ConnectionPanel, Soundboard } from "./room-extras";
import { RoomSkeleton } from "./room-skeleton";
import { MeetingLayout, VoiceGrid } from "./room-stage";
import { GuestHostBar } from "./guest-host-bar";
import { InviteToMeeting } from "./invite-to-meeting";
import { StreamStage } from "./stream-stage";
import { SoundElsewhereBanner } from "./voice-controls";
import { VoiceChatButton, VoiceChatPanel } from "./voice-chat-panel";
import { MeetingChip, StageBar } from "./voice-stage";
import { MeetingPoster } from "./meeting-poster";
import { useVoice } from "./voice-provider";

export interface VoiceRoomViewProps {
  roomId: string;
  /** Phones: back to the channel list. */
  onBack?: () => void;
  /** Opened from a meeting alert: join at once, muted, with the camera off. */
  autoJoin?: boolean;
}

/** "Farhan Mahmud", "Farhan Mahmud and Nadia Karim", "Farhan Mahmud, Nadia Karim and 3 others". */
function whoIsIn(people: RoomPerson[]): string {
  const names = people.map((p) => p.person.name);
  if (names.length <= 2) return names.join(" and ");
  const others = names.length - 2;
  return `${names[0]}, ${names[1]} and ${others} ${others === 1 ? "other" : "others"}`;
}

/**
 * A meeting room or a DM call, in Chat's main area, Discord style. Before joining: the room's name, who is inside
 * and one Join meeting button. In the meeting: the people as a grid (or the speaker large), and the controls along
 * the bottom. The room's chat sits beside it on wide screens.
 */
export function VoiceRoomView({ roomId, onBack, autoJoin }: VoiceRoomViewProps) {
  const { viewer } = useViewer();
  const { engine, snap, joinRoom } = useVoice();
  const detail = useResource(() => api.voice.room(roomId), [roomId]);
  const [summary, setSummary] = useState<VoiceRoomSummary | null>(null);
  // The meeting's chat: beside the stage from 1024px (shown when you join), over it on smaller screens (hidden).
  const [chatOpen, setChatOpen] = useState(false);
  const [view, setView] = useState<CallView>("grid");
  const [panel, setPanel] = useState<CallPanel | null>(null);
  const [full, setFull] = useState(false);
  const joined = snap.roomId === roomId && snap.phase !== "idle";
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  // Opened from a meeting alert: join once, muted, camera off. The browser asks for the microphone itself.
  const autoJoined = useRef(false);
  const readyToJoin = detail.status === "ready" && !detail.data.joinProblem;
  useEffect(() => {
    if (!autoJoin || autoJoined.current || joined || !readyToJoin) return;
    autoJoined.current = true;
    // Drop the flag so leaving and coming back does not join again by itself.
    const url = new URL(window.location.href);
    url.searchParams.delete("join");
    window.history.replaceState(window.history.state, "", url);
    void joinRoom(roomId, { muted: true });
  }, [autoJoin, joined, readyToJoin, joinRoom, roomId]);

  useEffect(() => {
    if (detail.status === "ready") setSummary(detail.data.summary);
  }, [detail.status, detail.data]);

  // Not joined: refresh who is inside every 6 seconds, without joining.
  useEffect(() => {
    if (joined || !roomId) return;
    const t = setInterval(detail.reload, 6_000);
    return () => clearInterval(t);
  }, [joined, roomId, detail.reload]);

  const exitFull = useCallback(() => {
    setFull(false);
    if (typeof document !== "undefined" && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, []);
  // Joining shows the chat beside the stage on wide screens; smaller ones keep the stage and open the chat when asked.
  useEffect(() => {
    // Only where the stage keeps room for the meeting beside the 320px chat; smaller screens open it from the button.
    if (joined) setChatOpen(window.matchMedia("(min-width: 1280px)").matches);
  }, [joined]);
  // Leaving the meeting closes full screen and the open panel.
  useEffect(() => {
    if (joined) return;
    setPanel(null);
    exitFull();
  }, [joined, exitFull]);
  // Escape in the browser's full screen ends it; keep the stage in step.
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  useEffect(() => () => exitFull(), [exitFull]);

  // Just left: the lobby list was fetched before, so refresh it at once and again a moment later (the room's own
  // update can land after the first answer), and meanwhile do not list yourself.
  const wasJoined = useRef(joined);
  const [leftAt, setLeftAt] = useState<number | null>(null);
  const reloadRef = useRef(detail.reload);
  reloadRef.current = detail.reload;
  useEffect(() => {
    const reload = () => reloadRef.current();
    if (wasJoined.current && !joined) {
      setLeftAt(Date.now());
      reload();
      const again = [setTimeout(reload, 1200), setTimeout(reload, 3500), setTimeout(() => setLeftAt(null), 6000)];
      wasJoined.current = joined;
      return () => again.forEach(clearTimeout);
    }
    if (joined) setLeftAt(null);
    wasJoined.current = joined;
  }, [joined]);

  const room = joined ? snap.room : detail.status === "ready" ? detail.data.room : null;
  const allPeople = useMemo(() => roomPeople(room, viewer.id), [room, viewer.id]);
  const people = useMemo(() => (leftAt === null ? allPeople : allPeople.filter((p) => !p.isMe)), [allPeople, leftAt]);

  if (detail.status === "loading" && !room) return <RoomSkeleton />;
  if (detail.status === "error" && !joined) return <PageError error={detail.error} onRetry={detail.reload} />;

  const title = room ? (room.kind === "channel" ? `#${room.name}` : room.name) : "Meeting room";
  const myDevices = room?.devices.filter((d) => d.userId === viewer.id).length ?? 0;
  const streams = roomStreams(people, snap.deviceId);
  // Watching a share that is still on: the shares take the stage, inside the meeting area.
  const watching = joined && snap.watching.some((id) => streams.some((s) => s.deviceId === id));
  const joinProblem = detail.status === "ready" ? detail.data.joinProblem : null;
  // A co-host (made by the host) moderates like the host; the server checks it again.
  const coHost = !!room?.guest?.coHosts.includes(viewer.id);
  const canModerate = (summary?.canModerate ?? false) || coHost;
  const meeting = detail.status === "ready" ? detail.data.meeting : null;
  const poster = meeting && posterPhase(meeting.start, now).phase === "countdown" ? <MeetingPoster meeting={meeting} inRoom={people.map((p) => p.person)} myId={viewer.id} /> : null;
  // A meeting room's chat, for the people in the meeting. DM calls have their own conversation.
  const chatHere = joined && (room?.kind === "lounge" || (room?.kind === "guest" && room.guestChat !== false));
  const toggleFull = () => {
    if (full) return exitFull();
    setFull(true);
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  return (
    <div className={cx("bb-vc-split", chatHere && "has-chat", chatHere && chatOpen && "is-chat-open", full && "is-full")}>
      <section className={cx("bb-vc-callview bb-vc-room", joined ? "is-joined" : "is-lobby")} aria-label={`Meeting room ${title}`}>
        <header className="bb-vc-top">
          {onBack ? (
            <button type="button" className="bb-vc-cb bb-vc-cb--ghost bb-vc-cb--sm" aria-label="Back to channels" title="Back" onClick={onBack}>
              <ArrowLeft className="bb-ico" aria-hidden />
            </button>
          ) : null}
          <Volume2 className="bb-ico bb-vc-top__ico" aria-hidden />
          <h1 className="bb-vc-top__name">{title}</h1>
          {/* In the meeting the dock steps aside, so the room itself says how the connection is. */}
          {joined ? (
            <span role="status" className={cx("bb-vc-top__state", snap.phase === "connected" && "bb-sr")}>
              {snap.phase === "connected" ? "Connected" : snap.phase === "joining" ? "Connecting..." : "Reconnecting..."}
            </span>
          ) : null}
          {room?.kind === "dm" && room.conversationId ? (
            <Link className="bb-vc-chip" href={routes.chat(room.conversationId)}>
              <Hash className="bb-ico" aria-hidden />
              Messages
            </Link>
          ) : room?.projectId ? (
            <Link className="bb-vc-chip" href={routes.project(room.projectId)}>
              <FolderKanban className="bb-ico" aria-hidden />
              Project
            </Link>
          ) : null}
          {detail.status === "ready" && detail.data.meeting ? <MeetingChip meeting={detail.data.meeting} /> : null}
          {joined ? <SoundElsewhereBanner /> : null}
          <span className="bb-vc-top__acts">
            {room?.kind === "channel" && summary?.canInvite && joined ? <InviteToMeeting roomId={roomId} room={room} /> : null}
            {room?.kind === "lounge" || room?.kind === "guest" ? <VoiceChatButton engine={engine} open={chatHere && chatOpen} disabled={!chatHere} onToggle={() => setChatOpen((o) => !o)} /> : null}
          </span>
        </header>

        {joined ? (
          <>
            {poster ? <div className="p-4">{poster}</div> : null}
            {room?.kind === "guest" && canModerate ? <GuestHostBar roomId={roomId} room={room} myId={viewer.id} /> : null}
            <div className="bb-vc-notices empty:hidden">
              {room?.kind === "lounge" ? <StageBar room={room} myId={viewer.id} canModerate={canModerate} /> : null}
            </div>
            <div className="bb-vc-room__main">
              {watching ? (
                <StreamStage people={people} streams={streams} />
              ) : view === "speaker" || room?.guest?.spotlightId ? (
                <MeetingLayout people={people} canModerate={canModerate} />
              ) : (
                <VoiceGrid people={people} streams={streams} canModerate={canModerate} />
              )}
            </div>
            <div className="bb-vc-room__foot">
              <CallBar room={room} myId={viewer.id} canModerate={canModerate} summary={summary} onSummary={setSummary} view={view} onView={setView} panel={panel} onPanel={setPanel} manyDevices={myDevices > 1} full={full} onFull={toggleFull} />
              <FullScreenButton full={full} onToggle={toggleFull} />
            </div>
            {panel ? (
              <div className="bb-vc-pop" role="dialog" aria-label={panel === "sounds" ? "Soundboard" : "Connection"}>
                <button type="button" className="bb-vc-cb bb-vc-cb--ghost bb-vc-cb--sm bb-vc-pop__close" aria-label="Close" onClick={() => setPanel(null)}>
                  <X className="bb-ico" aria-hidden />
                </button>
                {panel === "sounds" ? <Soundboard /> : <ConnectionPanel />}
              </div>
            ) : null}
          </>
        ) : (
          <div className="bb-vc-lobby">
            {poster}
            <h2 className="bb-vc-lobby__name">{title}</h2>
            {people.length > 0 ? (
              <>
                <ul className="bb-vc-lobby__faces" aria-label="In the meeting">
                  {people.slice(0, 8).map((p) => (
                    <li key={p.person.id} title={p.person.name}>
                      <Face className={cx("bb-vc-face", p.speaking && "is-speaking")} name={p.person.name} src={p.person.avatarUrl} />
                      <span className="bb-sr">{p.person.name}</span>
                    </li>
                  ))}
                </ul>
                <p className="bb-vc-lobby__line">
                  {whoIsIn(people)} {people.length === 1 ? "is" : "are"} in the meeting
                </p>
              </>
            ) : (
              <p className="bb-vc-lobby__line">No one is in the meeting yet</p>
            )}
            {joinProblem ? (
              <p className="bb-vc-lobby__problem" role="status">
                {joinProblem}
              </p>
            ) : (
              <Button variant="solid" className="bb-vc-joinbtn" busy={snap.phase === "joining"} busyLabel="Joining..." onClick={() => void joinRoom(roomId)}>
                Join meeting
              </Button>
            )}
          </div>
        )}
      </section>
      {chatHere ? <VoiceChatPanel engine={engine} myId={viewer.id} connected={snap.phase === "connected"} onClose={() => setChatOpen(false)} /> : null}
    </div>
  );
}
