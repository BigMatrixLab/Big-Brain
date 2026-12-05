import type { ReactNode } from "react";
import { MockPanel } from "@/dev/mock-panel";

/**
 * Centred layout for pages without the app shell: sign-in, invite, password
 * reset and the system pages. FUI adds its grid and scanlines through CSS.
 * The sign-in page brings its own full-screen stage (`.bb-opsstage`), so
 * the frame drops its padding and footer for it.
 */
export function PublicFrame({ children }: { children: ReactNode }) {
  return (
    <div className="bb-gridbg bb-scanlines flex min-h-dvh flex-col fui:[&:has(.bb-opsstage)>footer]:hidden">
      <div aria-hidden className="bb-scan-overlay hidden fui:block" />
      <main className="relative flex flex-1 flex-col items-center justify-center px-4 pt-10 pb-6 sm:pt-16 fui:has-[>.bb-opsstage]:items-stretch fui:has-[>.bb-opsstage]:p-0">
        {children}
      </main>
      <footer className="bb-publicfoot relative px-4 pt-2 pb-24 text-center type-meta text-text-muted sm:pb-6">
        Big-Matrix Solutions and Big-Matrix R&amp;D Lab
      </footer>
      <MockPanel />
    </div>
  );
}
