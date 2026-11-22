import type { Metadata } from "next";
import { InstallPage } from "@/modules/auth/pages/install-page";

export const metadata: Metadata = { title: "Install Big-Matrix Ops" };

export default function Page() {
  return <InstallPage />;
}
