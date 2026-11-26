"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { routes } from "@/shared/nav/routes";
import { PageSkeleton } from "@/shell/states";

/** /voice/?room=<id>: older links (meeting links, notifications). Voice now lives in Chat. */
export default function VoiceRoomPage() {
  const roomId = useSearchParams().get("room") ?? "";
  const router = useRouter();
  useEffect(() => {
    router.replace(roomId ? routes.voice(roomId) : routes.chat());
  }, [roomId, router]);
  return <PageSkeleton label="Opening the voice channel" />;
}
