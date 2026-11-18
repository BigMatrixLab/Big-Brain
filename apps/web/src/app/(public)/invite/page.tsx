import type { Metadata } from "next";
import { Suspense } from "react";
import { InvitePage } from "@/modules/auth/pages/invite-page";

export const metadata: Metadata = { title: "Set up your account" };

export default function Page() {
  return (
    <Suspense>
      <InvitePage />
    </Suspense>
  );
}
