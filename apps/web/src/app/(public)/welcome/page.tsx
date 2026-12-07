import type { Metadata } from "next";
import { WelcomePage } from "@/modules/auth/pages/welcome-page";

export const metadata: Metadata = { title: "Finish opening your account" };

export default function Page() {
  return <WelcomePage />;
}