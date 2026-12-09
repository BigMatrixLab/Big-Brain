"use client";

import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { AllClipsManager } from "./all-clips-manager";
import { ClipPrefsPanel } from "./clip-prefs-panel";
import { MyClipsPanel } from "./my-clips-panel";

/** Settings > Clips. Everyone sees My clips and the playback choices; Superadmins also get All clips. */
export function ClipsSection() {
  const { can } = useViewer();
  const library = useResource(() => api.clips.list({ tab: "all" }), [], { keepOnReload: true });
  return (
    <div className="flex flex-col gap-5">
      <MyClipsPanel library={library} />
      <ClipPrefsPanel />
      {can("superadmin") ? <AllClipsManager library={library} /> : null}
    </div>
  );
}
