import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

// Self-hosted fonts so the app works offline as a PWA. The browser only
// downloads a face when the active theme uses it.
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/noto-sans-bengali/400.css";
import "@fontsource/noto-sans-bengali/600.css";
// Emoji look the same everywhere. About 2 MB, fetched once, the first time an emoji is on screen. Apple devices use their own.
import "@fontsource/noto-color-emoji/index.css";
// Standard: Geist for all UI and display, Geist Mono for references only.
import "@fontsource-variable/geist/index.css";
import "@fontsource-variable/geist-mono/index.css";
// FUI: Saira and Rubik from the HUD kit.
import "@big-brain/hud-kit/fonts.css";
import "./globals.css";

import { DEFAULT_APPEARANCE, THEMES, THEME_STYLESHEETS, themeBootstrapScript } from "@/shared/theme/appearance";
import { ThemeProvider } from "@/shared/theme/theme-provider";
import { ServiceWorker } from "@/shared/pwa/service-worker";

export const metadata: Metadata = {
  title: { default: "Big-Matrix Ops", template: "%s · Big-Matrix Ops" },
  description: "Company brain for Big-Matrix Solutions and Big-Matrix R&D Lab",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "Big-Matrix Ops", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#161618" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-theme={DEFAULT_APPEARANCE.theme}
      data-mode={DEFAULT_APPEARANCE.mode}
      data-accent={DEFAULT_APPEARANCE.accent[DEFAULT_APPEARANCE.theme]}
      // The bootstrap script changes these attributes before React hydrates.
      suppressHydrationWarning
    >
      <head>
        {THEMES.flatMap((theme) =>
          THEME_STYLESHEETS[theme].map((href) => (
            <link key={href} rel="stylesheet" href={href} data-bb-theme={theme} suppressHydrationWarning />
          )),
        )}
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
      </head>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
