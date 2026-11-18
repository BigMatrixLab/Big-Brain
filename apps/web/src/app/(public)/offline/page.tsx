import type { Metadata } from "next";
import { OfflinePage } from "@/modules/auth/pages/offline-page";

export const metadata: Metadata = { title: "You are offline" };

export default function Page() {
  return <OfflinePage />;
}
