"use client";

import { useEffect, useRef } from "react";
import { Headphones, Link as LinkIcon } from "lucide-react";
import { Select, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { roomIdFromLink, roomLink } from "@/modules/voice/lib/room-link";
import { preferredRoom } from "../lib/online-room";
import { FIELD_IDS } from "./form-field-ids";

const OTHER = "__other";

export interface OnlineRoomFieldProps {
  projectId: string;
  link: string;
  error?: string;
  onLink: (link: string) => void;
  onBlur: () => void;
}

/**
 * Where an online meeting happens. By default it is held in a Big Brain voice room (no link to paste); "Another link"
 * is for a call somewhere else. With no voice room set up it is just the link box.
 */
export function OnlineRoomField({ projectId, link, error, onLink, onBlur }: OnlineRoomFieldProps) {
  const channels = useResource(() => api.voice.channels(), []);
  const rooms = channels.status === "ready" ? channels.data.filter((c) => c.enabled) : [];
  const roomId = roomIdFromLink(link);
  const chosenByPerson = useRef(false);

  // Until the person picks, follow the project: its own voice channel, else a company-wide one.
  const preferred = channels.status === "ready" ? preferredRoom(channels.data, projectId) : undefined;
  useEffect(() => {
    if (chosenByPerson.current || !preferred) return;
    const target = roomLink(preferred.id);
    if ((link === "" || roomId !== null) && link !== target) onLink(target);
  }, [preferred, link, roomId, onLink]);

  if (channels.status === "loading") return <p className="bb-muted m-0 type-meta">Loading meeting rooms...</p>;

  const linkField = (
    <TextField
      id={FIELD_IDS.link}
      type="url"
      inputMode="url"
      icon={LinkIcon}
      label="Meeting link"
      placeholder="https://meet.google.com/abc-defg-hij"
      value={link}
      error={error}
      onValueChange={onLink}
      onBlur={onBlur}
    />
  );
  if (rooms.length === 0) return linkField;

  const known = roomId !== null && rooms.some((r) => r.id === roomId);
  const value = known ? (roomId as string) : OTHER;
  return (
    <div className="flex flex-col gap-3">
      <Select
        id={FIELD_IDS.link}
        label="Where online"
        icon={Headphones}
        hint="People join from Big Brain. No link needed."
        options={[...rooms.map((r) => ({ value: r.id, label: r.projectName ? `${r.name} (${r.projectName})` : r.name })), { value: OTHER, label: "Another link (Google Meet, Zoom...)" }]}
        value={value}
        error={value === OTHER ? undefined : error}
        onChange={(e) => {
          chosenByPerson.current = true;
          onLink(e.target.value === OTHER ? "" : roomLink(e.target.value));
        }}
        onBlur={onBlur}
      />
      {value === OTHER ? (
        <TextField
          type="url"
          inputMode="url"
          icon={LinkIcon}
          label="Meeting link"
          placeholder="https://meet.google.com/abc-defg-hij"
          value={link}
          error={error}
          onValueChange={onLink}
          onBlur={onBlur}
        />
      ) : null}
    </div>
  );
}
