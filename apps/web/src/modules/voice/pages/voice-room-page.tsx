"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Headphones, LogOut, Mic, Play, ScreenShare, Video } from "lucide-react";
import type { VoiceRoomSummary } from "@big-brain/types";
import { Button, EmptyState } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader } from "@/shell/page-header";
import { PageError, PageSkeleton } from "@/shell/states";
import { roomPeople } from "../lib/people";
import { ConnectionPanel, RoomSettings, Soundboard } from "../components/room-extras";
import { MeetingLayout, VoiceGrid } from "../components/room-stage";
import { SoundElsewhereBanner } from "../components/voice-controls";
import { useVoice } from "../components/voice-provider";
import { WatchView } from "../components/watch-view";

/** /voice/?room=<id>: a voice room. Joined, it shows the stage; not joined, who is inside and Join. */
export default function VoiceRoomPage() {
  const roomId = useSearchParams().get("room") ?? "";
  const { viewer } = useViewer();
  const { engine, snap, joinRoom, setGoLiveOpen } = useVoice();
  const detail = useResource(() => api.voice.room(roomId), [roomId]);
  const [summary, setSummary] = useState<VoiceRoomSummary | null>(null);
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
  const title = room ? (room.kind === "channel" ? `#${room.name}` : room.name) : "Voice room";
  const myDevices = room?.devices.filter((d) => d.userId === viewer.id).length ?? 0;

  if (!roomId) return <PageError error={{ code: "not_found", message: "Open a voice room from a channel, a DM or a lounge." }} onRetry={detail.reload} />;
  if (detail.status === "loading" && !room) return <PageSkeleton label="Loading the room" />;
  if (detail.status === "error" && !joined) return <PageError error={detail.error} onRetry={detail.reload} />;

  const live = people.filter((p) => p.liveDevice && !p.isMe);
  const anyCamera = people.some((p) => p.cameraDevice) || !!snap.camera;
  const watching = joined && snap.watching.length > 0;
  const joinProblem = detail.status === "ready" ? detail.data.joinProblem : null;

  return (
    <div className="bb-vc-page">
      <PageHeader
        title={title}
        breadcrumbs={room?.conversationId ? [{ label: "Chat", href: routes.chat(room.conversationId) }] : [{ label: "Chat", href: routes.chat() }]}
        description={`${people.length} ${people.length === 1 ? "person" : "people"} in the room${room?.mode === "music" ? " · Music mode" : ""}`}
        actions={
          joined ? (
            <>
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
                Join room
              </Button>
            </>
          )
        }
      />
      {joined ? <SoundElsewhereBanner /> : null}
      {joinProblem && !joined ? <p className="bb-vc-note">{joinProblem}</p> : null}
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
              <Button variant="solid" icon={Mic} onClick={() => void joinRoom(roomId)}>
                Join room
              </Button>
            )
          }
        >
          Join and others see you in the chat list. Nothing is recorded and nothing about the call is kept.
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
        {summary?.canManage ? <RoomSettings summary={summary} onChange={setSummary} /> : null}
      </div>
    </div>
  );
}
