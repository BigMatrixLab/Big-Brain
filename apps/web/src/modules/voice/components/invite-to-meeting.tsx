"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import type { VoiceRoomState } from "@big-brain/types";
import { Button, Menu, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";

/**
 * A project's Lead or Overseer (or an Admin) invites a colleague into the channel's running meeting, even one who is not
 * in the project. They get a notification with a link, and can use this meeting only, not the project's channel.
 */
export function InviteToMeeting({ roomId, room }: { roomId: string; room: VoiceRoomState }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const people = useResource(() => (open ? api.people.list() : Promise.resolve(null)), [open]);
  const inRoom = new Set(room.people.map((p) => p.id));
  const choices = (people.status === "ready" ? (people.data ?? []) : []).filter((p) => p.status === "active" && !inRoom.has(p.id));

  const invite = async (id: string, name: string) => {
    try {
      await api.voice.invite(roomId, id);
      toast({ title: `Invited ${name}`, description: "They get a notification with a link to join.", tone: "success" });
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Could not send the invite.", tone: "danger" });
    }
  };

  return (
    <Menu
      label="Invite someone to this meeting"
      align="end"
      open={open}
      onOpenChange={setOpen}
      searchPlaceholder="Search people"
      emptyText={people.status === "loading" ? "Loading people..." : "No one to invite"}
      trigger={
        <Button size="sm" icon={UserPlus}>
          Invite
        </Button>
      }
      items={choices.map((p) => ({ id: p.id, label: p.name, description: p.title || p.role.name, onSelect: () => void invite(p.id, p.name) }))}
    />
  );
}
