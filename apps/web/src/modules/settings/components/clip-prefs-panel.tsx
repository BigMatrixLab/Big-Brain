"use client";

import { Monitor, Play } from "lucide-react";
import { Panel, SettingRow } from "@big-brain/ui";
import { useClipPrefs } from "@/shared/clips/prefs";

/** The two clip choices, kept in this browser. Each applies at once. */
export function ClipPrefsPanel() {
  const { autoplay, meetingVideo, setPrefs } = useClipPrefs();
  return (
    <Panel title="Playback" icon={Play} headingLevel={3} meta="This browser">
      <div className="flex flex-col gap-3">
        <SettingRow
          icon={Play}
          title="Play clips automatically in chat"
          description="A clip that arrives while the chat is open plays once, with sound. Old clips wait for Play."
          checked={autoplay}
          onCheckedChange={(on) => setPrefs({ autoplay: on })}
        />
        <SettingRow
          icon={Monitor}
          title="Show clip video in meetings, sound always plays"
          description="A small video appears in the corner while a clip plays. Turn off to hear the sound only."
          checked={meetingVideo}
          onCheckedChange={(on) => setPrefs({ meetingVideo: on })}
        />
      </div>
    </Panel>
  );
}
