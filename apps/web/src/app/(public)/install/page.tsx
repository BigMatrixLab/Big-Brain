import type { Metadata } from "next";
import { InstallPage } from "@/modules/auth/pages/install-page";

export const metadata: Metadata = { title: "Install Big Brain" };

export default function Page() {
  return <InstallPage />;
}
