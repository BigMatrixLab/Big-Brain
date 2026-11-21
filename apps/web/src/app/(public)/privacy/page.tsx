import type { Metadata } from "next";
import { PrivacyPage } from "@/modules/legal/pages/privacy-page";

export const metadata: Metadata = { title: "Privacy policy" };

/** Public: the privacy policy, also linked from Google's consent screen for calendar sync. */
export default function Page() {
  return <PrivacyPage />;
}
