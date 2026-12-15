"use client";

import { Suspense } from "react";
import GuestJoinPage from "@/modules/voice/pages/guest-join-page";

/** Public: the link a host shares for a guest meeting. Outside the app shell, no sign-in (decision 0021). */
export default function Page() {
  return (
    <Suspense fallback={null}>
      <GuestJoinPage />
    </Suspense>
  );
}
