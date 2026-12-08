"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, FolderKanban, Hash, Headphones, LogOut, Mic, Play, ScreenShare, Users, Video } from "lucide-react";
import type { VoiceRoomSummary } from "@big-brain/types";
import { Button, EmptyState, IconButton, cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageError, PageSkeleton } from "@/shell/states";
import { roomPeople } from "../lib/people";
import { ConnectionPanel, RoomSettings, RoomSettingsMenu, Soundboard } from "./room-extras";
import { MeetingLayout, VoiceGrid } from "./room-stage";
import { SoundElsewhereBanner } from "./voice-controls";
import { VoiceChatButton, VoiceChatPanel } from "./voice-chat-panel";
import { HandButton, MeetingChip, StageBar, StageButton } from "./voice-stage";
import { useVoice } from "./voice-provider";
import { WatchView } from "./watch-view";

export interface VoiceRoomViewProps {
  roomId: string;
  /** Phones: back to the channel list. */
  onBack?: () => void;
}

/**
 * A voice channel or call, shown in Chat's main area (approved voice.html, section 3):
 * title, the project chip and who is in the room above; the stage below. Not joined,
 * it shows who is inside and Join; joined, the tile grid, or the meeting layout once a
 * camera is on, and the theater view while watching a stream.
 */
export function VoiceRoomView({ roomId, onBack }: VoiceRoomViewProps) {
  const { viewer } = useViewer();
  const { engine, snap, joinRoom, setGoLiveOpen } = useVoice();
  const detail = useResource(() => api.voice.room(roomId), [roomId]);
  const [summary, setSummary] = useState<VoiceRoomSummary | null>(null);
  // Phones and tablets show the chat over the call when asked; wide screens show it beside the call.
  const [chatOpen, setChatOpen] = useState(false);
  const joined = snap.roomId === roomId && snap.phase !== "idle";

  useEffect(() => {
    if (detail.status === "ready") setSummary(detail.data.summary);
  }, [detail.status, detail.data]);

  // Not joined: refresh who is inside every 15 seconds, without joining.
  useEffect(() => {
    if (joined || !roomId) return;
    const t = setInterval(detail.reload, 15_000);
    return () => clearInterval(t);
  }, [joined, roomId, detail.reload]);

  const room = joined ? snap.room : detail.status === "ready" ? detail.data.room : null;
  const people = useMemo(() => roomPeople(room, viewer.id), [room, viewer.id]);

  if (detail.status === "loading" && !room) return <PageSkeleton label="Loading the voice channel" />;
  if (detail.status === "error" && !joined) return <PageError error={detail.error} onRetry={detail.reload} />;

  const title = room ? (room.kind === "channel" ? `#${room.name}` : room.name) : "Voice channel";
  const myDevices = room?.devices.filter((d) => d.userId === viewer.id).length ?? 0;
  const live = people.filter((p) => p.liveDevice && !p.isMe);
  const anyCamera = people.some((p) => p.cameraDevice) || !!snap.camera;
  const watching = joined && snap.watching.length > 0;
  const joinProblem = detail.status === "ready" ? detail.data.joinProblem : null;

  // A voice channel's chat, for the people in the call. DM calls have their own conversation.
  const chatHere = joined && room?.kind === "lounge";

  return (
    <div className={cx("bb-vc-split", chatHere && "has-chat", chatHere && chatOpen && "is-chat-open")}>
    <section className="bb-vc-callview" aria-label={`Voice channel ${title}`}>
      <div className="bb-vc-mhead">
        {onBack ? <IconButton label="Back to channels" tooltip="Back" icon={ArrowLeft} onClick={onBack} /> : null}
        <h1>{title}</h1>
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
        {summary?.canManage ? <RoomSettingsMenu summary={summary} onChange={setSummary} className="bb-vc-mhead__more fui:hidden" /> : null}
      </div>
      <div className="bb-vc-msub">
        <span className="bb-vc-count">
          <Users className="bb-ico" aria-hidden />
          In the room<b>{people.length}</b>
        </span>
        {room?.mode === "music" ? <span className="bb-vc-count">Music mode</span> : null}
        <span className="bb-vc-msub__acts">
          {joined ? (
            <>
              {chatHere ? <VoiceChatButton engine={engine} onOpen={() => setChatOpen(true)} /> : null}
              {chatHere ? <HandButton engine={engine} raised={(room?.hands ?? []).some((h) => h.userId === viewer.id)} /> : null}
              {chatHere && summary?.canModerate ? <StageButton roomId={roomId} stage={!!room?.stage} /> : null}
              {myDevices > 1 ? (
                <Button icon={LogOut} onClick={() => void engine.leave(true)}>
                  Leave on all devices
                </Button>
              ) : null}
              <Button variant="solid" icon={ScreenShare} onClick={() => (snap.sharing ? void engine.stopLive() : setGoLiveOpen(true))}>
                {snap.sharing ? "Stop streaming" : "Go live"}
              </Button>
            </>
          ) : joinProblem ? null : (
            <>
              <Button icon={Video} onClick={() => void joinRoom(roomId, { camera: true })}>
                Join with camera
              </Button>
              <Button variant="solid" icon={Mic} busy={snap.phase === "joining"} onClick={() => void joinRoom(roomId)}>
                Join voice
              </Button>
            </>
          )}
        </span>
      </div>
      {joined ? <SoundElsewhereBanner /> : null}
      {joined && room?.kind === "lounge" ? <StageBar room={room} myId={viewer.id} canModerate={summary?.canModerate ?? false} /> : null}
      {joinProblem && !joined ? <p className="bb-vc-note bb-notice">{joinProblem}</p> : null}
      {joined && live.length > 0 ? (
        <div className="bb-vc-livebar" role="group" aria-label="Live now">
          {live.map((p) => (
            <Button key={p.person.id} size="sm" icon={Play} onClick={() => p.liveDevice && engine.watch(p.liveDevice)}>
              {`Watch ${p.person.name}'s stream`}
            </Button>
          ))}
        </div>
      ) : null}
      {people.length === 0 ? (
        <EmptyState
          icon={Headphones}
          title="Nobody is here yet"
          panel
          action={
            joinProblem ? undefined : (
              <Button icon={Mic} onClick={() => void joinRoom(roomId)}>
                Join voice
              </Button>
            )
          }
        >
          One place for voice and video: join to talk, turn your camera on or share your screen. Nothing is recorded and nothing about the call is kept.
        </EmptyState>
      ) : joined && anyCamera ? (
        <MeetingLayout people={people} canModerate={summary?.canModerate ?? false} />
      ) : (
        <VoiceGrid people={people} canModerate={joined && (summary?.canModerate ?? false)} />
      )}
      {watching ? <WatchView people={people} onExit={() => engine.unwatch()} /> : null}
      <div className="bb-vc-extras">
        {joined ? <Soundboard /> : null}
        {joined ? <ConnectionPanel /> : null}
        {/* FUI keeps its settings card; Standard has the gear in the header instead. */}
        {summary?.canManage ? (
          <div className="standard:hidden">
            <RoomSettings summary={summary} onChange={setSummary} />
          </div>
        ) : null}
      </div>
    </section>
    {chatHere ? <VoiceChatPanel engine={engine} myId={viewer.id} connected={snap.phase === "connected"} onClose={() => setChatOpen(false)} /> : null}
    </div>
  );
}
