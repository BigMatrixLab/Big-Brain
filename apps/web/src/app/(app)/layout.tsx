"use client";

import type { ReactNode } from "react";
import { AppShell } from "@/shell/app-shell";

/** Every signed-in page sits inside the app shell (sidebar, toolbar, command menu). */
export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
