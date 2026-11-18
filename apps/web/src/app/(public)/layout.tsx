import type { ReactNode } from "react";
import { PublicFrame } from "@/modules/auth/components/public-frame";

/** Pages without the app shell: sign-in, invite, password reset, offline and install guide. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return <PublicFrame>{children}</PublicFrame>;
}
