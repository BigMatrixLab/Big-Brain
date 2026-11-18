import type { Metadata } from "next";
import { TwoFactorPage } from "@/modules/auth/pages/two-factor-page";

export const metadata: Metadata = { title: "Two-step sign-in" };

export default function Page() {
  return <TwoFactorPage />;
}
