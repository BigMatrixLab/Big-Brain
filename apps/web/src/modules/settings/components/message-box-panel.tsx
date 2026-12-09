"use client";

import { MessageSquare } from "lucide-react";
import { Panel, SettingRow } from "@big-brain/ui";
import { useComposerPreference, writeComposerPreference } from "@/modules/chat/lib/composer-preference";

/** Fallback for one release: the old plain message box, saved on this device. */
export function MessageBoxPanel() {
  const preference = useComposerPreference();
  return (
    <Panel title="Message box" icon={MessageSquare} headingLevel={3}>
      <SettingRow
        icon={MessageSquare}
        title="Use the plain message box"
        description="Turn this on if the new message box gives you trouble. Formatting then uses the toolbar and Markdown marks."
        checked={preference === "plain"}
        onCheckedChange={(on) => writeComposerPreference(on ? "plain" : "rich")}
      />
    </Panel>
  );
}
