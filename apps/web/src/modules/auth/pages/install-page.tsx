"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Bell, BellOff, CircleCheck, Download, Monitor, Smartphone, TriangleAlert } from "lucide-react";
import { Alert, Button, LoadingRegion, Skeleton } from "@big-brain/ui";
import { pushSupport, type PushSupport } from "@/shared/pwa/push";
import { routes } from "@/shared/nav/routes";
import { AuthCard, TextLink } from "../components/auth-card";

/** The browser's install prompt event (Chrome, Edge, Android). Not in the DOM types yet. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface DeviceStatus {
  push: PushSupport;
  installed: boolean;
}

const STATUS: Record<PushSupport, { tone: "success" | "attention" | "danger"; icon: LucideIcon; title: string; text: string }> = {
  supported: {
    tone: "success",
    icon: Bell,
    title: "This device can get push notifications",
    text: "Turn them on in Settings > Notifications. Installing Big-Matrix Ops also gives it its own window and icon.",
  },
  "needs-install": {
    tone: "attention",
    icon: TriangleAlert,
    title: "Add Big-Matrix Ops to your Home Screen to get notifications",
    text: "On iPhone and iPad, push notifications only work when Big-Matrix Ops is opened from the Home Screen. Follow the steps below.",
  },
  unsupported: {
    tone: "danger",
    icon: BellOff,
    title: "This browser cannot show push notifications",
    text: "Use Safari on iPhone or iPad (iOS 16.4 or later), or Chrome or Edge on Android and computers.",
  },
};

/** How to install Big-Matrix Ops as an app, so push notifications work (especially on iPhone). */
export function InstallPage() {
  const [device, setDevice] = useState<DeviceStatus | null>(null);
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [outcome, setOutcome] = useState<"accepted" | "dismissed" | null>(null);

  useEffect(() => {
    setDevice({ push: pushSupport(), installed: window.matchMedia("(display-mode: standalone)").matches });
    const capture = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", capture);
    return () => window.removeEventListener("beforeinstallprompt", capture);
  }, []);

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    setOutcome(choice.outcome);
    setPrompt(null);
  };

  return (
    <AuthCard
      wide
      title="Install Big-Matrix Ops"
      subtitle="Add Big-Matrix Ops to your phone or computer so it opens like an app and can send you notifications."
      foot={<TextLink href={routes.home} className="type-meta">Go to Home</TextLink>}
    >
      <section aria-labelledby="install-device" className="flex flex-col gap-2">
        <h2 id="install-device" className="bb-label m-0 fui:uppercase">
          This device
        </h2>
        {device === null ? (
          <LoadingRegion label="Checking this device" className="flex flex-col gap-2">
            <Skeleton shape="block" height={64} />
          </LoadingRegion>
        ) : device.installed ? (
          <Alert tone="success" icon={CircleCheck} title="Big-Matrix Ops is installed on this device">
            {device.push === "supported" ? "Push notifications can be turned on in Settings > Notifications." : STATUS[device.push].text}
          </Alert>
        ) : (
          <Alert
            tone={STATUS[device.push].tone}
            icon={STATUS[device.push].icon}
            title={STATUS[device.push].title}
            actions={
              prompt ? (
                <Button variant="solid" icon={Download} onClick={() => void install()}>
                  Install Big-Matrix Ops
                </Button>
              ) : null
            }
          >
            {outcome === "accepted"
              ? "Big-Matrix Ops is installing. Open it from your Home Screen, Dock or Start menu."
              : outcome === "dismissed"
                ? "Install was cancelled. You can install any time from this page or your browser's menu."
                : STATUS[device.push].text}
          </Alert>
        )}
      </section>

      <Guide icon={Smartphone} title="iPhone and iPad">
        <li>Open Big-Matrix Ops in Safari. Other browsers on iPhone cannot add it with notifications.</li>
        <li>
          Tap the <strong>Share</strong> button, the square with an arrow pointing up, at the bottom of the screen (top right on iPad).
        </li>
        <li>
          Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
        </li>
        <li>Open Big-Matrix Ops from the new icon on your Home Screen and sign in.</li>
        <li>
          Go to <strong>Settings &gt; Notifications</strong> and allow notifications when your iPhone asks.
        </li>
      </Guide>
      <p className="type-meta m-0 -mt-2 text-text-muted">Needs iOS or iPadOS 16.4 or later.</p>

      <Guide icon={Smartphone} title="Android">
        <li>Open Big-Matrix Ops in Chrome.</li>
        <li>
          Tap the menu (three dots) and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.
        </li>
        <li>Allow notifications when asked. They work in Chrome even before you install.</li>
      </Guide>

      <Guide icon={Monitor} title="Computer">
        <li>
          In Chrome or Edge, click the install icon at the right of the address bar, or open the menu and choose{" "}
          <strong>Install Big-Matrix Ops</strong>.
        </li>
        <li>
          In Safari on a Mac (macOS Sonoma or later), choose <strong>File &gt; Add to Dock</strong>.
        </li>
        <li>Notifications appear in your computer&apos;s notification centre.</li>
      </Guide>
    </AuthCard>
  );
}

function Guide({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2" aria-label={`Install on ${title}`}>
      <h2 className="type-panel-title m-0 flex items-center gap-2 text-text">
        <Icon className="bb-ico text-text-muted" aria-hidden />
        {title}
      </h2>
      <ol className="type-body m-0 flex list-decimal flex-col gap-1.5 pl-6 text-text marker:text-text-muted">{children}</ol>
    </section>
  );
}
