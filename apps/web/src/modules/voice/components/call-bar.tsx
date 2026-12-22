"use client";

import { useRouter } from "next/navigation";
import { AudioLines, Ellipsis, Gauge, Hand, LogOut, Maximize, Megaphone, Mic, MicOff, Minimize, PhoneOff, PictureInPicture2, ScreenShare, ScreenShareOff, Settings, Video, VideoOff } from "lucide-react";
import type { VoiceRoomState, VoiceRoomSummary } from "@big-brain/types";
import { Menu, cx, useToast, type MenuEntry } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { SHARE_RESOLUTIONS } from "../lib/media";
import { openOrbPip, pipSupported } from "../lib/pip";
import { isTouchDevice } from "../lib/wake-lock";
import { roomSettingsItems, useRoomSave } from "./room-extras";
import { useStageAction } from "./voice-stage";
import { useVoice } from "./voice-provider";
import { useCanShareScreen } from "../lib/use-can-share-screen";

export type CallView = "grid" | "speaker";
export type CallPanel = "sounds" | "connection";

export interface CallBarProps {
  room: VoiceRoomState | null;
  myId: string;
  canModerate: boolean;
  /** The room's settings; Admins and Superadmins change the audio mode from More. */
  summary: VoiceRoomSummary | null;
  onSummary: (next: VoiceRoomSummary) => void;
  view: CallView;
  onView: (view: CallView) => void;
  panel: CallPanel | null;
  onPanel: (panel: CallPanel | null) => void;
  /** More than one of the viewer's devices is in the meeting. */
  manyDevices: boolean;
  /** Full screen, also in More: on a narrow stage the corner button gives way to the bar. */
  full: boolean;
  onFull: () => void;
}

/**
 * The meeting's controls along the bottom of the stage, Discord style: microphone and camera, then screen sharing,
 * raise hand and a "More" menu, then the red Leave. Everything else (grid or speaker view, deafen, the soundboard,
 * the stage, settings) sits in "More".
 */
export function CallBar({ room, myId, canModerate, summary, onSummary, view, onView, panel, onPanel, manyDevices, full, onFull }: CallBarProps) {
  const { engine, snap, toggleShare, guest } = useVoice();
  const canShare = useCanShareScreen();
  const router = useRouter();
  const { toast } = useToast();
  const stageAction = useStageAction(room?.roomId ?? "");
  const saveRoom = useRoomSave(summary, onSummary);
  const camera = !!snap.camera;
  const live = !!snap.sharing;
  const lounge = room?.kind === "lounge";
  const raised = lounge && (room?.hands ?? []).some((h) => h.userId === myId);
  const micBlocked = snap.muted && !engine.canTalk();
  const floatable = isTouchDevice() && pipSupported();

  const more: MenuEntry[] = [
    { kind: "checkbox", id: "grid", label: "Grid view", description: "Everyone the same size. Off: the speaker large.", checked: view === "grid", onSelect: () => onView(view === "grid" ? "speaker" : "grid") },
    { kind: "checkbox", id: "deafen", label: "Deafen", description: "Hear nobody, and mute your microphone", checked: snap.deafened, onSelect: () => engine.setDeafened(!snap.deafened) },
    ...(snap.sharing
      ? ([
          {
            kind: "checkbox",
            id: "motion",
            label: "Smooth motion",
            description: "60 fps, for video and animation. Off: the sharpest text at 30 fps.",
            checked: snap.sharing.mode === "motion",
            onSelect: () => void engine.setShareMode(snap.sharing?.mode === "motion" ? "detail" : "motion"),
          },
        ] as MenuEntry[])
      : []),
    { id: "full", label: full ? "Exit full screen" : "Full screen", icon: full ? Minimize : Maximize, onSelect: onFull },
    // Phones: the call orb in a floating window, so you can use other apps and stay heard (Android) or see the call.
    ...(floatable
      ? [
          {
            id: "float",
            label: "Float the call",
            description: "A small orb over your other apps while you are in the call",
            icon: PictureInPicture2,
            onSelect: () =>
              void openOrbPip().then((ok) => {
                if (!ok) toast({ tone: "danger", title: "This browser did not let the call float. Allow picture in picture for it in your phone's settings." });
              }),
          } as MenuEntry,
        ]
      : []),
    // Your share's quality: applies to the share running now, or to your next one.
    { kind: "separator", id: "sep-quality" },
    { kind: "group", id: "quality", label: live ? "Share quality" : "Share quality, for your next share" },
    ...SHARE_RESOLUTIONS.map(
      (res): MenuEntry => ({
        kind: "radio",
        id: `res-${res}`,
        label: res === "auto" ? "Auto" : `${res}p`,
        description:
          live && snap.shareLowered && snap.shareRes === res
            ? "At 720p for now: your connection cannot carry more. It goes back up by itself."
            : res === "auto"
              ? "Your screen's own size, up to 1440p. Drops to 720p if your connection cannot keep up."
              : res === 1080
                ? "Drops to 720p if your connection cannot keep up."
                : undefined,
        checked: snap.shareRes === res,
        onSelect: () => void engine.setShareResolution(res),
      }),
    ),
    { kind: "separator", id: "sep-tools" },
    ...(guest ? [] : [{ id: "sounds", label: panel === "sounds" ? "Hide soundboard" : "Soundboard", icon: AudioLines, onSelect: () => onPanel(panel === "sounds" ? null : "sounds") } as MenuEntry]),
    { id: "connection", label: panel === "connection" ? "Hide connection" : "Connection", icon: Gauge, onSelect: () => onPanel(panel === "connection" ? null : "connection") },
    ...(lounge && canModerate && room
      ? [
          {
            id: "stage",
            label: room.stage ? "End stage" : "Start stage",
            description: room.stage ? "Everyone can talk again" : "Only the people you choose can talk",
            icon: Megaphone,
            onSelect: () => void stageAction(room.stage ? "end" : "start", undefined, room.stage ? "Stage ended: everyone can talk" : "Stage started: only speakers can talk"),
          },
        ]
      : []),
    ...(manyDevices ? [{ id: "leave-all", label: "Leave on all devices", icon: LogOut, onSelect: () => void engine.leave(true) }] : []),
    ...(summary?.canManage ? ([{ kind: "separator", id: "sep-room" }, ...roomSettingsItems(summary, saveRoom)] as MenuEntry[]) : []),
    { kind: "separator", id: "sep-settings" },
    ...(guest ? [] : [{ id: "settings", label: "Voice and video settings", icon: Settings, onSelect: () => router.push(routes.settings("voice")) } as MenuEntry]),
  ];

  return (
    <div className="bb-vc-bar" role="toolbar" aria-label="Meeting controls">
      <div className="bb-vc-bar__group">
        <button
          type="button"
          className={cx("bb-vc-cb", snap.muted && "is-off")}
          aria-label={snap.muted ? "Unmute microphone" : "Mute microphone"}
          aria-disabled={micBlocked || undefined}
          title={micBlocked ? "Only speakers can talk on the stage" : `${snap.muted ? "Unmute" : "Mute"} (Ctrl Shift M)`}
          aria-keyshortcuts="Control+Shift+M"
          onClick={() => engine.setMuted(!snap.muted)}
        >
          {snap.muted ? <MicOff className="bb-ico" aria-hidden /> : <Mic className="bb-ico" aria-hidden />}
        </button>
        <button
          type="button"
          className="bb-vc-cb"
          aria-label={camera ? "Turn camera off" : "Turn camera on"}
          title={camera ? "Turn camera off" : "Turn camera on"}
          onClick={() => void engine.setCamera(!camera).catch(() => toast({ tone: "danger", title: "Could not turn the camera on. Allow it in your browser and try again." }))}
        >
          {camera ? <Video className="bb-ico" aria-hidden /> : <VideoOff className="bb-ico" aria-hidden />}
        </button>
      </div>
      <div className="bb-vc-bar__group">
        {canShare ? (
        <button
          type="button"
          className={cx("bb-vc-cb", live && "is-on")}
          aria-pressed={live}
          aria-label={live ? "Stop sharing your screen" : "Share your screen"}
          title={live ? "Stop sharing" : "Share your screen"}
          onClick={toggleShare}
        >
          {live ? <ScreenShareOff className="bb-ico" aria-hidden /> : <ScreenShare className="bb-ico" aria-hidden />}
        </button>
        ) : null}
        {lounge ? (
          <button type="button" className={cx("bb-vc-cb", raised && "is-on")} aria-pressed={raised} aria-label={raised ? "Lower hand" : "Raise hand"} title={raised ? "Lower hand" : "Raise hand"} onClick={() => engine.setHand(!raised)}>
            <Hand className="bb-ico" aria-hidden />
          </button>
        ) : null}
        <Menu
          label="More meeting options"
          items={more}
          className="w-[min(300px,calc(100vw-32px))]"
          trigger={
            <button type="button" className="bb-vc-cb" aria-label="More options" title="More options">
              <Ellipsis className="bb-ico" aria-hidden />
            </button>
          }
        />
      </div>
      <button type="button" className="bb-vc-cb bb-vc-cb--leave" aria-label="Leave meeting" title="Leave meeting" onClick={() => void engine.leave()}>
        <PhoneOff className="bb-ico" aria-hidden />
      </button>
    </div>
  );
}

/** Full screen, bottom right of the stage. */
export function FullScreenButton({ full, onToggle }: { full: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="bb-vc-cb bb-vc-cb--ghost bb-vc-corner" aria-pressed={full} aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen" : "Full screen"} onClick={onToggle}>
      {full ? <Minimize className="bb-ico" aria-hidden /> : <Maximize className="bb-ico" aria-hidden />}
    </button>
  );
}
